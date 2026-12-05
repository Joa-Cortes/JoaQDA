import asyncio
import bleach
import bs4
import chardet
import codecs
import importlib_resources
import io
import re
import jinja2
import logging
import opentelemetry.trace
import os
import prometheus_client
from prometheus_async.aio import time as prom_async_time
import shutil
import subprocess
from subprocess import CalledProcessError
import subtitle_parser
import sys
import tempfile
from xml.etree import ElementTree

from . import ocr
from ..ocr import pipeline as ocr_pipeline
from ..ocr.tools import OcrError
from ..utils import log_and_wait_proc, sanitize_filename


logger = logging.getLogger(__name__)
tracer = opentelemetry.trace.get_tracer(__name__)


BUCKETS = [1.0, 2.0, 3.0, 4.0, 5.0,
           6.0, 8.0, 10.0, 12.0, 15.0, 18.0,
           22.0, 26.0, 30.0, 36.0, 42.0, 48.0, 60.0, 90.0]
PROM_CALIBRE_TOHTML = prometheus_client.Counter(
    'convert_calibre_tohtml_total',
    "Conversions to HTML using Calibre (calibre_to_html())",
)
PROM_CALIBRE_TOHTML_TIME = prometheus_client.Histogram(
    'convert_calibre_tohtml_seconds',
    "Time to convert to HTML using Calibre (calibre_to_html())",
    buckets=BUCKETS,
)
PROM_WVWARE_TOHTML = prometheus_client.Counter(
    'convert_wvware_tohtml_total',
    "Conversions to HTML using wvHtml (wvware_to_html())",
)
PROM_WVWARE_TOHTML_TIME = prometheus_client.Histogram(
    'convert_wvware_tohtml_seconds',
    "Time to convert to HTML using wvHtml (wvware_to_html())",
)
PROM_CALIBRE_FROMHTML = prometheus_client.Counter(
    'convert_calibre_fromhtml_total',
    "Conversions from HTML using Calibre (calibre_from_html())",
    ['extension'],
)
PROM_CALIBRE_FROMHTML_TIME = prometheus_client.Histogram(
    'convert_calibre_fromhtml_seconds',
    "Time to convert from HTML using Calibre (calibre_from_html())",
    buckets=BUCKETS,
)
PROM_CONVERT_PROCESSES = prometheus_client.Gauge(
    'convert_processes',
    "Number of conversion processes currently running",
)
PROM_CONVERT_QUEUE = prometheus_client.Gauge(
    'convert_queue',
    "Number of conversions waiting to run",
)


HTML_EXTENSIONS = ('.htm', '.html', '.xhtml')


template_env = jinja2.Environment(
    loader=jinja2.FileSystemLoader(
        [importlib_resources.files('joaqda').joinpath('ui').joinpath('templates')],
    ),
    autoescape=jinja2.select_autoescape(['html']),
)


class ConversionError(ValueError):
    """Error converting document.
    """


class UnsupportedFormat(ConversionError):
    """This format is not supported.
    """
    def __init__(self, msg="Unsupported file format",):
        super(UnsupportedFormat, self).__init__(msg)


PROC_TERM_GRACE = 5

PROC_MAX_CONCURRENT = 4


class MeasuredSemaphore(asyncio.Semaphore):
    def __init__(self, value, metric_acquired, metric_waiting):
        super(MeasuredSemaphore, self).__init__(value)
        self._metric_acquired = metric_acquired
        self._metric_waiting = metric_waiting

    async def acquire(self):
        self._metric_waiting.inc()
        ret = await super(MeasuredSemaphore, self).acquire()
        self._metric_waiting.dec()
        self._metric_acquired.inc()
        return ret

    def release(self):
        super(MeasuredSemaphore, self).release()
        self._metric_acquired.dec()


subprocess_sem = MeasuredSemaphore(
    PROC_MAX_CONCURRENT,
    PROM_CONVERT_PROCESSES,
    PROM_CONVERT_QUEUE,
)


async def _check_call_threadpool(cmd, timeout, env=None):
    async with subprocess_sem:
        with tracer.start_as_current_span(
            'taguette/subprocess',
            attributes={'command': ' '.join(cmd)},
        ):
            return await asyncio.get_event_loop().run_in_executor(
                None,
                lambda: subprocess.check_call(cmd, timeout=timeout, env=env),
            )


async def _check_call_asyncio(cmd, timeout, env=None):
    async with subprocess_sem:
        with tracer.start_as_current_span(
            'taguette/subprocess',
            attributes={'command': ' '.join(cmd)},
        ):
            proc = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                env=env,
            )
            try:
                retcode = await asyncio.wait_for(
                    log_and_wait_proc(logger, proc),
                    timeout=timeout,
                )
            except asyncio.TimeoutError:
                logger.warning(
                    "Process didn't finish before %ds timeout: %r",
                    timeout, cmd,
                )
                try:
                    proc.terminate()
                    try:
                        await asyncio.wait_for(proc.wait(), PROC_TERM_GRACE)
                    except asyncio.TimeoutError:
                        proc.kill()
                except ProcessLookupError:
                    pass
                raise asyncio.TimeoutError from None
            else:
                if retcode != 0:
                    raise CalledProcessError(retcode, cmd)


if sys.platform == 'win32':
    check_call = _check_call_threadpool
else:
    check_call = _check_call_asyncio


_BOX_RE = re.compile(r'^\d+(\.\d+)?( \d+(\.\d+)?){3}$')


def _page_attr(tag, name, value):
    """Atributos permitidos para páginas con OCR superpuesto (todos validados)."""
    if tag == 'div':
        return ((name == 'class' and value == 'jq-page')
                or (name in ('data-page', 'data-w', 'data-h') and re.match(r'^\d+(\.\d+)?$', value) is not None))
    if tag == 'span':
        return ((name == 'class' and value in ('jq-ol', 'jq-ol jq-lc'))
                or (name == 'data-b' and _BOX_RE.match(value) is not None)
                or (name == 'data-c' and re.match(r'^\d{1,3}$', value) is not None))
    if tag == 'img':
        return ((name == 'src' and value == '/static/missing.png')
                or (name == 'data-page' and re.match(r'^\d+$', value) is not None)
                or (name == 'alt' and value == ''))
    if tag == 'a':
        return name in ('href', 'title')
    return False


def get_html_body(body):
    soup = bs4.BeautifulSoup(body, 'html5lib')
    for tag in ['head', 'script', 'style']:
        for e in soup.find_all(tag):
            e.extract()
    for e in soup.find_all('img'):
        e.attrs['src'] = '/static/missing.png'
    for e in soup.find_all('a'):
        if 'href' not in e.attrs:
            e.replace_with(e.text)
            continue
        href = e.attrs['href'].lower()
        if not (href.startswith('http://') or
                href.startswith('https://') or
                href.startswith('mailto:')):
            e.attrs['title'] = e.attrs['href']
            del e.attrs['href']
        else:
            if 'title' in e.attrs:
                del e.attrs['title']
    body = str(soup)
    del soup

    body = bleach.clean(
        body,
        tags={
            'p', 'br', 'code', 'blockquote', 'pre',
            'sub', 'sup', 'caption',
            'a', 'img', 'div', 'span',
            'h1', 'h2', 'h3', 'h4', 'h5',
            'strong', 'em', 'b', 'u', 'q', 'del',
            'ul', 'ol', 'li', 'dl', 'dt', 'dd',
            'table', 'thead', 'tbody', 'tr', 'th', 'td',
            'colgroup', 'col',
        },
        attributes=_page_attr,
        strip=True,
    )

    body = body.strip()

    return body


def is_html_safe(text):
    """Check whether the given HTML is safe.

    For situation where we cannot run `get_html_body()`, this will throw out
    unsafe HTML.
    """
    if isinstance(text, bytes):
        try:
            text = text.decode('utf-8')
        except UnicodeDecodeError as e:
            logging.warning("is_html_safe(): %s", e)
            return False
    elif not isinstance(text, str):
        raise TypeError("is_html_safe() expects str or bytes, not %r" % (
            type(text).__name__,
        ))

    soup = bs4.BeautifulSoup(text, 'html5lib')
    for e in soup.find_all('img'):
        if e.attrs.get('src') != '/static/missing.png':
            return False

    cleaned = bleach.clean(
        text,
        tags={
            'p', 'br', 'code', 'blockquote', 'pre',
            'sub', 'sup', 'caption',
            'a', 'img', 'div', 'span',
            'h1', 'h2', 'h3', 'h4', 'h5',
            'strong', 'em', 'b', 'u', 'q', 'del',
            'ul', 'ol', 'li', 'dl', 'dt', 'dd',
            'table', 'thead', 'tbody', 'tr', 'th', 'td',
            'colgroup', 'col',
        },
        attributes=_page_attr,
        strip=True,
    )


    return (
        text.strip().replace('/>', '>')
        == cleaned.strip().replace('/>', '>')
    )


@tracer.start_as_current_span('taguette/convert/calibre_to_html')
@prom_async_time(PROM_CALIBRE_TOHTML_TIME)
async def calibre_to_html(input_filename, temp_dir, config):
    PROM_CALIBRE_TOHTML.inc()

    output_dir = os.path.join(temp_dir, 'output')
    output = []
    convert = 'ebook-convert'
    if os.environ.get('CALIBRE'):
        convert = os.path.join(os.environ['CALIBRE'], convert)
    cmd = [convert, input_filename, output_dir]

    def run_calibre(cmd):
        logger.info("Running: %s", ' '.join(cmd))
        return check_call(
            cmd,
            config['CONVERT_TO_HTML_TIMEOUT'],
            env=dict(os.environ, TMPDIR=temp_dir),
        )

    ext = os.path.splitext(input_filename)[1].lower()
    try:
        if ext == '.txt':
            cmd.append('--formatting-type=plain')
            await run_calibre(cmd)
        else:
            if ext == '.pdf':
                cmd.append('--no-images')
            cmd_heuristics = cmd + ['--enable-heuristics']
            try:
                await run_calibre(cmd_heuristics)
            except asyncio.TimeoutError:
                logger.warning("Calibre timed out, trying again without "
                               "heuristics...")
                await run_calibre(cmd)
    except asyncio.TimeoutError:
        raise ConversionError("Calibre took too long and was stopped") from None
    except OSError:
        raise ConversionError(
            "This format needs Calibre, which is not installed. "
            "Save the file as .docx, .html or .txt and try again."
        ) from None
    except CalledProcessError:
        raise ConversionError("Calibre couldn't convert that file") from None
    logger.info("ebook-convert successful")

    manifests = [e.lower() for e in os.listdir(output_dir)]
    manifests = [e for e in manifests if e.endswith('.opf')]
    if not manifests:
        logger.error("No OPF manifest in Calibre's output")
        raise ConversionError("Invalid output from Calibre")
    elif manifests == ['content.opf']:
        manifest = 'content.opf'
    elif len(manifests) > 1 and 'content.opf' in manifests:
        logger.warning("Calibre's output contains multiple OPF "
                       "manifests! Using content.opf")
        manifest = 'content.opf'
    elif len(manifests) == 1 and manifests[0] != 'content.opf':
        manifest, = manifests
        logger.warning("Unusual name for OPF manifest in Calibre's "
                       "output: %r", manifest)
    else:
        logger.error("Multiple OPF manifests in Calibre's output: "
                     "%r" % manifests)
        raise ConversionError("Invalid output from Calibre")

    size = os.stat(os.path.join(output_dir, manifest)).st_size
    if size > config['OPF_OUT_SIZE_LIMIT']:
        logger.warning("OPF manifest is %d bytes; aborting", size)
        raise ConversionError("Output manifest is too long")

    logger.info("Parsing OPF manifest %s", manifest)
    tree = ElementTree.parse(os.path.join(output_dir, manifest))
    root = tree.getroot()
    ns = '{http://www.idpf.org/2007/opf}'
    if root.tag not in ('package', ns + 'package'):
        logger.error("Invalid root tag in OPF manifest: %r", root.tag)
        raise ConversionError("Invalid output from Calibre")
    manifests = [tag for tag in root
                 if tag.tag in ('manifest', ns + 'manifest')]
    if len(manifests) != 1:
        logger.error("OPF has %d <manifest> nodes", len(manifests))
        raise ConversionError("Invalid output from Calibre")
    manifest, = manifests
    spines = [tag for tag in root
              if tag.tag in ('spine', ns + 'spine')]
    if len(spines) != 1:
        logger.error("OPF has %d <spine> nodes", len(spines))
        raise ConversionError("Invalid output from Calibre")
    spine, = spines

    items = {}
    for item in manifest:
        if item.tag not in ('item', ns + 'item'):
            continue
        try:
            name = item.attrib['href']
            mimetype = item.attrib['media-type']
            id_ = item.attrib['id']
        except KeyError:
            logger.error("Missing attributes from <item> in OPF "
                         "manifest. Present: %s",
                         ', '.join(item.attrib))
            raise ConversionError("Invalid output from Calibre") from None
        else:
            items[id_] = name, mimetype
    logger.info("Read %d items", len(items))

    size = 0
    for item in spine:
        if item.tag not in ('itemref', ns + 'itemref'):
            continue
        try:
            idref = item.attrib['idref']
        except KeyError:
            logger.error("Missing attribute 'idref' from <itemref> in "
                         "OPF manifest. Present: %s",
                         ', '.join(item.attrib))
            raise ConversionError("Invalid output from Calibre") from None
        try:
            output_name, output_mimetype = items[idref]
        except KeyError:
            logger.error("Spine entry references missing item %r",
                         idref)
            raise ConversionError("Invalid output from Calibre") from None
        if output_mimetype not in HTML_MIMETYPES:
            logger.warning("Ignoring item %r, mimetype=%r",
                           idref, output_mimetype)
            continue
        output_filename = os.path.join(output_dir, output_name)
        if not os.path.isfile(output_filename):
            logger.error("Missing file from output dir: %r",
                         output_name)
            raise ConversionError("Invalid output from Calibre")

        logger.info("Reading in %r", output_name)
        size += os.stat(output_filename).st_size
        if size > config['HTML_OUT_SIZE_LIMIT']:
            logger.warning(
                "File is %d bytes for a total of %d bytes; aborting",
                os.stat(output_filename).st_size,
                size,
            )
            raise ConversionError("Output file is too long")
        with open(output_filename, 'rb') as fp:
            output.append(get_html_body(fp.read()))

    return '\n'.join(output)


@tracer.start_as_current_span('taguette/convert/wvware_to_html')
@prom_async_time(PROM_WVWARE_TOHTML_TIME)
async def wvware_to_html(input_filename, tmp, config):
    PROM_WVWARE_TOHTML.inc()
    output_filename = os.path.join(tmp, 'output.html')

    convert = 'wvHtml'
    if os.environ.get('WVHTML'):
        convert = os.environ['WVHTML']
    cmd = [convert, input_filename, output_filename]
    logger.info("Running: %s", ' '.join(cmd))
    try:
        await check_call(cmd, config['CONVERT_TO_HTML_TIMEOUT'])
    except OSError:
        raise ConversionError(
            "Old Word 97 (.doc) files need wvHtml, which is not installed. "
            "Save the file as .docx and try again."
        ) from None
    except CalledProcessError:
        raise ConversionError("wvHtml couldn't convert that file") from None
    except asyncio.TimeoutError:
        raise ConversionError("wvHtml took too long and was stopped") from None
    logger.info("wvHtml successful")

    with open(output_filename, 'rb') as fp:
        return get_html_body(fp.read())


def _plain_text_to_html(text):
    """Turn plain text into HTML paragraphs (blank line = new paragraph)."""
    import html as html_mod
    text = text.replace('\r\n', '\n').replace('\r', '\n')
    paragraphs = [p for p in re.split(r'\n\s*\n', text) if p.strip()]
    return ''.join(
        '<p>%s</p>' % html_mod.escape(p.strip()).replace('\n', '<br>\n')
        for p in paragraphs
    )


def _decode_text(body):
    charset = chardet.detect(body)['encoding'] or 'utf-8'
    try:
        return body.decode(charset)
    except (LookupError, UnicodeDecodeError):
        return body.decode('utf-8', errors='replace')


def native_to_html(body, ext):
    """Convert simple formats in pure Python, no Calibre needed.

    Returns None if the format isn't handled natively.
    """
    if ext in ('.txt', '.text', '.md', '.markdown'):
        return get_html_body(_plain_text_to_html(_decode_text(body)))
    elif ext == '.docx':
        try:
            import mammoth
        except ImportError:
            return None
        try:
            result = mammoth.convert_to_html(io.BytesIO(body))
        except Exception as e:
            raise ConversionError("Invalid .docx file: %s" % (e,)) from None
        return get_html_body(result.value)
    return None


OCR_MISSING = (
    "This file is a scan (it has no selectable text) and the OCR tools are not installed. "
    "The OCR component that ships with JoaQDA could not be found. Reinstall JoaQDA (the 'ocr' folder must sit next to the program; "
    "see docs/FEATURES.md), then import it again. Meanwhile you can paste the text or import a .txt, .docx or PDF with selectable text."
)


def native_pdf_to_html(body):
    """Extract the text of a PDF with pypdf (fallback when Calibre is absent).
    """
    try:
        import pypdf
    except ImportError:
        return None
    try:
        reader = pypdf.PdfReader(io.BytesIO(body))
        pages = [(page.extract_text() or '') for page in reader.pages]
    except Exception as e:
        raise ConversionError("Invalid PDF file: %s" % (e,)) from None
    text = '\n\n'.join(pages)
    if not text.strip():
        raise ConversionError(OCR_MISSING)
    return get_html_body(_plain_text_to_html(text))


HTML_MIMETYPES = {'text/html', 'application/xhtml+xml'}


async def to_html(body, content_type, filename, config):
    logger.info("Converting file %r, type %r", filename, content_type)

    ext = os.path.splitext(filename)[1].lower()
    if ext in HTML_EXTENSIONS:
        return get_html_body(body)
    native = native_to_html(body, ext) if ext else None
    if native is not None:
        return native
    elif ext in ocr.IMAGE_EXTENSIONS:
        try:
            text = await ocr.image_text(body, ext, config)
        except ocr.OcrUnavailable:
            raise ConversionError(OCR_MISSING) from None
        except ocr.OcrError as e:
            raise ConversionError(str(e)) from None
        if not text.strip():
            raise ConversionError("No text was recognised in this image.")
        return get_html_body(_plain_text_to_html(text))
    elif not ext:
        raise ConversionError("This file doesn't have an extension!")
    elif ext == '.doc':
        tmp = tempfile.mkdtemp(prefix='taguette_wv_')
        try:
            input_filename = os.path.join(tmp, sanitize_filename(filename))
            with open(input_filename, 'wb') as fp:
                fp.write(body)

            return await wvware_to_html(input_filename, tmp, config)
        finally:
            shutil.rmtree(tmp)
    elif ext in ('.srt', '.vtt'):

        if ext == '.vtt':
            parser_cls = subtitle_parser.WebVttParser
        else:
            parser_cls = subtitle_parser.SrtParser

        charset = chardet.detect(body)['encoding'] or 'utf-8'
        file = io.BytesIO(body)
        try:
            file = codecs.getreader(charset)(file)
        except LookupError:
            file = codecs.getreader('utf-8')(file)

        try:
            parser = parser_cls(file)
            parser.parse()
        except subtitle_parser.SubtitleError as e:
            raise ConversionError("Invalid subtitle file: %s" % (e,)) from None

        output = io.StringIO()
        subtitle_parser.render_html(parser.subtitles, output)
        return output.getvalue()
    else:
        ocr_missing = False
        if ext == '.pdf':
            try:
                scanned = await ocr.pdf_text_if_scanned(body, config)
            except ocr.OcrUnavailable:
                scanned = None
                ocr_missing = True
            except ocr.OcrError as e:
                raise ConversionError(str(e)) from None
            if scanned is not None:
                if not scanned.strip():
                    raise ConversionError("No text was recognised in this PDF.")
                return get_html_body(_plain_text_to_html(scanned))

        tmp = tempfile.mkdtemp(prefix='taguette_calibre_')
        try:
            input_filename = os.path.join(tmp, filename)
            with open(input_filename, 'wb') as fp:
                fp.write(body)

            try:
                html = await calibre_to_html(
                    input_filename,
                    tmp,
                    config,
                )
                if ocr_missing and not html_to_plaintext(html).strip():
                    raise ConversionError(OCR_MISSING)
                return html
            except ConversionError as e:
                if ocr_missing and str(e) == OCR_MISSING:
                    raise
                if ext == '.pdf' and 'needs Calibre' in str(e):
                    fallback = native_pdf_to_html(body)
                    if fallback is not None:
                        if ocr_missing and not html_to_plaintext(fallback).strip():
                            raise ConversionError(OCR_MISSING) from None
                        return fallback
                raise
        finally:
            shutil.rmtree(tmp)


async def to_html_with_media(body, content_type, filename, config):
    """Como ``to_html``, pero un escaneo conserva su apariencia.

    Devuelve ``(html, media)``; ``media`` son las imágenes de página
    ``[(nombre, mimetype, bytes)]`` que hay que guardar con el documento.
    Si no hay nada que conservar (o faltan las herramientas) es ``to_html``.
    """
    ext = os.path.splitext(filename)[1].lower()
    result = None
    try:
        if ext in ocr.IMAGE_EXTENSIONS and config.get('OCR_KEEP_LAYOUT', True):
            result = await ocr_pipeline.recognize_image(body, ext, config)
        elif ext == '.pdf' and config.get('OCR_KEEP_LAYOUT', True):
            result = await ocr_pipeline.recognize_pdf(body, config)
    except OcrError:
        result = None                      # sin motor o archivo ilegible: to_html da el mensaje claro
    except Exception:
        logger.exception("Could not keep the layout of %r", filename)
        result = None
    if result is not None and '<span class="jq-ol' in result.html:
        return get_html_body(result.html), result.media
    return await to_html(body, content_type, filename, config), []


async def to_html_chunks(body, content_type, filename, config):
    html = await to_html(body, content_type, filename, config)
    return html


@tracer.start_as_current_span('taguette/convert/calibre_from_html')
@prom_async_time(PROM_CALIBRE_FROMHTML_TIME)
async def calibre_from_html(html, extension, config):
    PROM_CALIBRE_FROMHTML.labels(extension).inc()

    tmp = tempfile.mkdtemp(prefix='taguette_calibre_')
    try:
        input_filename = os.path.join(tmp, 'input.html')
        with open(input_filename, 'w', encoding='utf-8') as fp:
            fp.write(html)
        output_filename = os.path.join(tmp, 'output.%s' % extension)
        convert = 'ebook-convert'
        if os.environ.get('CALIBRE'):
            convert = os.path.join(os.environ['CALIBRE'], convert)
        cmd = [convert, input_filename, output_filename,
               '--page-breaks-before=/']
        logger.info("Running: %s", ' '.join(cmd))
        try:
            await check_call(cmd, config['CONVERT_FROM_HTML_TIMEOUT'],
                             env=dict(os.environ, TMPDIR=tmp))
        except OSError:
            raise ConversionError(
                "Exporting to this format needs Calibre, which is not "
                "installed. Export to HTML and convert it yourself."
            ) from None
        except CalledProcessError:
            raise ConversionError("Calibre couldn't convert that file") from None
        except asyncio.TimeoutError:
            raise ConversionError("Calibre took too long and was stopped") from None
        logger.info("ebook-convert successful")
        if not os.path.isfile(output_filename):
            raise RuntimeError("Output file does not exist")
    except Exception:
        shutil.rmtree(tmp)
        raise
    else:
        def reader():
            try:
                with open(output_filename, 'rb') as fp:
                    chunk = fp.read(4096)
                    yield chunk
                    while len(chunk) == 4096:
                        chunk = fp.read(4096)
                        if chunk:
                            yield chunk
            finally:
                shutil.rmtree(tmp)

        return reader()


def html_to_html(html, config):
    _ = config
    future = asyncio.get_event_loop().create_future()
    future.set_result([html])
    return future


html_to_extensions = {
    'html': (html_to_html,
             'text/html; charset=utf-8'),
    'doc': (lambda html, config: calibre_from_html(html, 'docx', config),
            'application/vnd.openxmlformats-officedocument.'
            'wordprocessingml.document; charset=utf-8'),
    'docx': (lambda html, config: calibre_from_html(html, 'docx', config),
             'application/vnd.openxmlformats-officedocument.'
             'wordprocessingml.document; charset=utf-8'),
    'pdf': (lambda html, config: calibre_from_html(html, 'pdf', config),
            'application/pdf'),
    'rtf': (lambda html, config: calibre_from_html(html, 'rtf', config),
            'application/rtf'),
}
for n in html_to_extensions:
    PROM_CALIBRE_FROMHTML.labels(n).inc(0)


def html_to(html, extension, config):
    try:
        func, mimetype = html_to_extensions[extension.lower()]
    except KeyError:
        raise UnsupportedFormat from None
    return mimetype, asyncio.ensure_future(func(html, config))


def html_to_plaintext(html):
    soup = bs4.BeautifulSoup(html, 'html5lib')
    return soup.get_text(' ', strip=True)
