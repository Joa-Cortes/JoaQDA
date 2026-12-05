"""Pruebas de la parte pura del OCR que conserva la apariencia (no necesita Tesseract)."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))
from joaqda.exchange import ocr  # noqa: E402
from joaqda.ocr import tools as ocr_tools  # noqa: E402

TSV = (
    "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext\n"
    "4\t1\t1\t1\t1\t0\t10\t20\t200\t30\t-1\t\n"
    "5\t1\t1\t1\t1\t1\t10\t20\t90\t30\t95\tHola\n"
    "5\t1\t1\t1\t1\t2\t110\t22\t100\t28\t90\tmundo\n"
    "5\t1\t1\t1\t2\t1\t10\t60\t50\t30\t91\t<b>&\n"
    "5\t1\t1\t1\t2\t2\t70\t60\t50\t30\t-1\tbasura\n"
)


class LayoutTest(unittest.TestCase):
    def test_parse_tsv_groups_words_into_lines(self):
        lines = ocr.parse_tsv(TSV)
        self.assertEqual(len(lines), 2)
        self.assertEqual(lines[0], {'x': 10, 'y': 20, 'w': 200, 'h': 30, 'text': 'Hola mundo'})

    def test_html_is_escaped_and_structured(self):
        html = ocr.layout_html([(1000, 500, ocr.parse_tsv(TSV))])
        self.assertIn('<div class="jq-page" data-page="1" data-w="1000" data-h="500">', html)
        self.assertIn('data-b="10 20 200 30">Hola mundo </span>', html)
        self.assertIn('&lt;b&gt;&amp;', html)
        self.assertNotIn('<b>', html)

    def test_bbox_layout(self):
        xml = ('<?xml version="1.0"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><body><doc>'
               '<page width="612" height="792"><flow><block><line xMin="1" yMin="2" xMax="31" yMax="12">'
               '<word>Uno</word><word>dos</word></line></block></flow></page></doc></body></html>')
        (w, h, lines), = ocr.parse_bbox_layout(xml)
        self.assertEqual((w, h, lines[0]['text']), (612.0, 792.0, 'Uno dos'))

    def test_page_names(self):
        self.assertEqual(ocr.page_name(7), 'pagina-007.jpg')


if __name__ == '__main__':
    unittest.main()


def test_find_tool_uses_joaqda_ocr_dir(tmp_path, monkeypatch):
    d = tmp_path / 'tesseract'; d.mkdir()
    exe = d / 'tesseract'; exe.write_text('#!/bin/sh\n'); exe.chmod(0o755)
    monkeypatch.setenv('PATH', str(tmp_path / 'nada'))
    monkeypatch.setenv('JOAQDA_OCR_DIR', str(tmp_path))
    assert ocr.find_tool('tesseract') == str(exe)


def test_status_lists_missing_tools(monkeypatch):
    monkeypatch.setenv('PATH', '/nonexistent')
    monkeypatch.setattr(ocr_tools, '_tool_dirs', lambda: [])
    assert ocr.status() == ['tesseract']   # Poppler ya no hace falta: pdfium lee los PDF


def test_gif_and_webp_are_images():
    assert '.gif' in ocr.IMAGE_EXTENSIONS and '.webp' in ocr.IMAGE_EXTENSIONS
