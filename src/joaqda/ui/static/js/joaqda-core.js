if(!Object.entries) {
  Object.entries = function(obj) {
    var ownProps = Object.keys(obj),
      i = ownProps.length,
      resArray = new Array(i);
    while(i--) {
      resArray[i] = [ownProps[i], obj[ownProps[i]]];
    }

    return resArray;
  };
}

function sortByKey(array, key, reverse) {
  var orderByX = 1;
  if(reverse){
    orderByX = -1
  }
  array.sort(function(a, b) {
    if(key(a) < key(b)) {
      return -1 * orderByX;
    } else if(key(a) > key(b)) {
      return 1 * orderByX;
    } else {
      return 0;
    }
  });
}

function encodeGetParams(params) {
  return Object.entries(params)
    .filter(function(kv) { return kv[1] !== undefined; })
    .map(function(kv) { return kv.map(encodeURIComponent).join("="); })
    .join("&");
}

var _escapeA = new RegExp('&', 'g'),
    _escapeL = new RegExp('<', 'g'),
    _escapeG = new RegExp('>', 'g'),
    _escapeQ = new RegExp('"', 'g'),
    _escapeP = new RegExp("'", 'g');
function escapeHtml(s) {
  return s
    .replace(_escapeA, "&amp;")
    .replace(_escapeL, "&lt;")
    .replace(_escapeG, "&gt;")
    .replace(_escapeQ, "&quot;")
    .replace(_escapeP, "&#039;");
}

function nextElement(node) {
  while(node && !node.nextSibling) {
    node = node.parentNode;
  }
  if(!node) {
    return null;
  }
  node = node.nextSibling;
  while(node.firstChild) {
    node = node.firstChild;
  }
  return node;
}

var onlyWhitespace = new RegExp('^[\r\n\t]*$');

function getScrollPos() {
  var doc = document.scrollingElement || document.documentElement, body = document.body;
  var x = (doc && doc.scrollLeft || body && body.scrollLeft || 0) - (doc.clientLeft || 0);
  var y = (doc && doc.scrollTop || body && body.scrollTop || 0) - (doc.clientTop || 0);
  return {x: x, y: y};
}

function getCookie(name) {
  var r = document.cookie.match("\\b" + name + "=([^;]*)\\b");
  return r ? r[1] : undefined;
}

function ApiError(response, message) {
  if(!message) {
    message = "Status " + response.status;
  }
  this.status = response.status;
  this.message = message;
}
ApiError.prototype.toString = function() {
  return this.message;
};

function getJSON(url='', args) {
  if(args) {
    args = '?' + encodeGetParams(args);
  } else {
    args = '';
  }
  return fetch(
    base_path + url + args,
    {
      credentials: 'same-origin',
      mode: 'same-origin',
      redirect: 'error'
    }
  ).then(function(response) {
    if(response.status != 200) {
      return response.json()
      .then(
      function(json) {
        if("error" in json) {
          throw new ApiError(response, json.error);
        } else {
          throw new ApiError(response);
        }
      },
      function() {
        throw new ApiError(response);
      }
      );
    }
    return response.json().catch(function() { throw new ApiError(response, "Invalid JSON"); });
  });
}

function deleteURL(url='', args) {
  if(args) {
    args = encodeGetParams(args);
  } else {
    args = '';
  }
  var xsrf = getCookie('_xsrf');
  return fetch(
    base_path + url + '?' + (xsrf !== undefined ? '_xsrf=' + encodeURIComponent(xsrf) + '&' : '') + args,
    {
      credentials: 'same-origin',
      mode: 'same-origin',
      cache: 'no-cache',
      redirect: 'error',
      method: 'DELETE'
    }
  ).then(function(response) {
    if(response.status != 204) {
      throw new ApiError(response);
    }
  });
}

function postJSON(url='', data={}, args) {
  if(args) {
    args = encodeGetParams(args);
  } else {
    args = '';
  }
  var xsrf = getCookie('_xsrf');
  return fetch(
    base_path + url + '?' + (xsrf !== undefined ? '_xsrf=' + encodeURIComponent(xsrf) + '&' : '') + args,
    {
      credentials: 'same-origin',
      mode: 'same-origin',
      cache: 'no-cache',
      redirect: 'error',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8'
      },
      body: JSON.stringify(data)
    }
  ).then(function(response) {
    if(response.status != 200) {
      return response.json()
      .then(
      function(json) {
        if("error" in json) {
          throw new ApiError(response, json.error);
        } else {
          throw new ApiError(response);
        }
      },
      function() {
        throw new ApiError(response);
      }
      );
    }
    return response.json().catch(function() { throw new ApiError(response, "Invalid JSON"); });
  });
}

function patchJSON(url='', data={}, args) {
  if(args) {
    args = encodeGetParams(args);
  } else {
    args = '';
  }
  var xsrf = getCookie('_xsrf');
  return fetch(
    base_path + url + '?' + (xsrf !== undefined ? '_xsrf=' + encodeURIComponent(xsrf) + '&' : '') + args,
    {
      credentials: 'same-origin',
      mode: 'same-origin',
      cache: 'no-cache',
      redirect: 'error',
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json; charset=utf-8'
      },
      body: JSON.stringify(data)
    }
  ).then(function(response) {
    if(response.status != 204) {
      return response.json()
      .then(
      function(json) {
        if("error" in json) {
          throw new ApiError(response, json.error);
        } else {
          throw new ApiError(response);
        }
      },
      function() {
        throw new ApiError(response);
      }
      );
    } else {
      return null;
    }
  });
}

if(window.TextEncoder) {
  function lengthUTF8(s) {
    return (new TextEncoder('utf-8').encode(s)).length;
  }
} else {
  function lengthUTF8(s) {
    var l = s.length;
    for(var i = s.length - 1; i >= 0; --i) {
      var code = s.charCodeAt(i);
      if(code > 0x7f && code <= 0x7ff) ++l;
      else if(code > 0x7ff && code <= 0xffff) l += 2;
      if (code >= 0xDC00 && code <= 0xDFFF) i--;
    }
    return l;
  }
}

function escapeRegExp(string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

window.addEventListener('load', function() {

  (function($) {
    $.fn.drags = function(opt) {
      opt = $.extend({handle:"",cursor:"move"}, opt);
      if(opt.handle === "") {
          var $el = this;
      } else {
          var $el = this.find(opt.handle);
      }

      return $el.css('cursor', opt.cursor).on("mousedown", function(e) {
        if(opt.handle === "") {
          var $drag = $(this).addClass('draggable');
        } else {
          var $drag = $(this).addClass('active-handle').parent().addClass('draggable');
        }
        var z_idx = $drag.css('z-index'),
            drg_h = $drag.outerHeight(),
            drg_w = $drag.outerWidth(),
            pos_y = $drag.offset().top + drg_h - e.pageY,
            pos_x = $drag.offset().left + drg_w - e.pageX;
        $drag.css('z-index', 1000).parents().on("mousemove", function(e) {
          $('.draggable').offset({
            top:e.pageY + pos_y - drg_h,
            left:e.pageX + pos_x - drg_w
          }).on("mouseup", function() {
            $(this).removeClass('draggable').css('z-index', z_idx);
          });
        });
        e.preventDefault();
      }).on("mouseup", function() {
        if(opt.handle === "") {
          $(this).removeClass('draggable');
        } else {
          $(this).removeClass('active-handle').parent().removeClass('draggable');
        }
      });
    }
  })(jQuery);
});

function showSpinner() {
  $('#spinner-modal').modal('show');
}

function hideSpinner() {
  $('#spinner-modal').modal('hide');
}

var chunk_offsets = [];

function describePos(node, offset) {

  offset = lengthUTF8(node.textContent.substring(0, offset));
  while(!node.id) {
    if(node.previousSibling) {
      node = node.previousSibling;
      offset += lengthUTF8(node.textContent);
    } else {
      node = node.parentNode;
    }
  }
  if(node.id.substring(0, 11) != 'doc-offset-') {
    return null;
  }
  return parseInt(node.id.substring(11)) + offset;
}

function locatePos(pos) {

  var chunk_start = 0;
  for(var i = 0; i < chunk_offsets.length; ++i) {
    if(chunk_offsets[i] > pos) {
      break;
    }
    chunk_start = chunk_offsets[i];
  }

  var offset = pos - chunk_start;
  var node = document.getElementById('doc-offset-' + chunk_start);
  while(node.firstChild) {
    node = node.firstChild;
  }
  while(offset > 0) {
    if(lengthUTF8(node.textContent) >= offset) {
      break;
    } else {
      offset -= lengthUTF8(node.textContent);
      node = nextElement(node);
    }
  }
  return [node, offset]
}

var current_selection = null;

function describeSelection() {
  var sel = window.getSelection();
  if(sel.rangeCount != 0) {
    var range = sel.getRangeAt(0);
    if(!range.collapsed) {
      var start = describePos(range.startContainer, range.startOffset);
      var end = describePos(range.endContainer, range.endOffset);
      if(start !== null && end !== null) {
        return [start, end];
      }
    }
  }
  return null;
}

function restoreSelection(saved) {
  var sel = window.getSelection();
  sel.removeAllRanges();
  if(saved !== null) {
    var range = document.createRange();
    var start = locatePos(saved[0]);
    var end = locatePos(saved[1]);
    range.setStart(start[0], start[1]);
    range.setEnd(end[0], end[1]);
    sel.addRange(range);
  }
}

function splitAtPos(pos, after) {
  var node = pos[0], idx = pos[1];
  if(idx === 0) {

    return node;
  } else if(idx >= lengthUTF8(node.textContent)) {

    return nextElement(node);
  } else {

    var idx_char = 0;
    while(idx > 0) {
      var code = node.textContent.charCodeAt(idx_char);
      if(code <= 0x7f) idx -= 1;
      else if(code <= 0x7ff) idx -= 2;
      else if(code <= 0xffff) idx -= 3;
      else idx -= 4;
      idx_char += 1;
    }
    if(idx_char >= node.textContent.length) {
      console.error("Error computing character position!");
      idx_char = node.textContent.length - 1;
    }

    return node.splitText(idx_char);
  }
}

function highlightSelection(saved, id, clickedCallback, title) {
  console.log("Highlighting", saved);
  if(saved === null) {
    return;
  }
  var start = locatePos(saved[0]);
  start = splitAtPos(start, false);
  var end = locatePos(saved[1]);
  end = splitAtPos(end, true);

  var node = start;
  while(node != end) {
    var next = nextElement(node);
    if(node.nodeType == 3
     && node.textContent
     && !node.textContent.match(onlyWhitespace)) {
      var span = document.createElement('a');
      span.className = 'highlight highlight-' + id;
      span.setAttribute('data-highlight-id', '' + id);
      span.setAttribute('title', title);
      span.addEventListener('click', clickedCallback);
      node.parentNode.insertBefore(span, node);
      span.appendChild(node);
    }
    node = next;
  }
}

var project_name_input = document.getElementById('project-name');
var project_name = project_name_input.value;

var project_description_input = document.getElementById('project-description');
var project_description = project_description_input.value;

function setProjectMetadata(metadata, form=true) {
  if(project_name == metadata.project_name
   && project_description == metadata.description) {
    return;
  }

  project_name = metadata.project_name;
  project_description = metadata.description;

  if(form) {
    project_name_input.value = project_name;
    project_description_input.value = project_description;
  }

  var elems = document.getElementsByClassName('project-name');
  for(var i = 0; i < elems.length; ++i) {
    elems[i].textContent = project_name;
  }
  console.log("Project metadata updated");
}

function projectMetadataChanged() {
  if(project_name_input.value != project_name
   || project_description_input.value != project_description) {
    console.log("Posting project metadata update");
    var meta = {
      name: project_name_input.value,
      description: project_description_input.value
    };
    postJSON(
      '/api/project/' + project_id,
      meta
    )
    .then(function() {
      setProjectMetadata(meta, false);
    })
    .catch(function(error) {
      console.error("Failed to update project metadata:", error);
      alert(gettext("Couldn't update project metadata!") + "\n\n" + error);
      project_name_input.value = project_name;
      project_description_input.value = project_description;
    });
  }
}

document.getElementById('project-metadata-form').addEventListener('submit', function(e) {
  e.preventDefault();
  projectMetadataChanged();
});
project_name_input.addEventListener('blur', projectMetadataChanged);
project_description_input.addEventListener('blur', projectMetadataChanged);

var current_document = null;
var current_tag = null;
var last_added_tag = null;
var documents_list = document.getElementById('documents-list');

function linkDocument(elem, doc_id) {
  var url = base_path + '/project/' + project_id + '/document/' + doc_id;
  elem.setAttribute('href', url);
  elem.addEventListener('click', function(e) {
    e.preventDefault();
    window.history.pushState({document_id: doc_id}, "Document " + doc_id, url);
    loadDocument(doc_id);
  });
}

function updateDocumentsList() {

  while(documents_list.firstChild) {
    var first = documents_list.firstChild;
    if(first.classList
     && first.classList.contains('special-item-button')) {
      break;
    }
    documents_list.removeChild(first);
  }

  var before = documents_list.firstChild;
  var entries = Object.entries(documents);
  sortByKey(entries, function(e) { return e[1].name; });
  for(var i = 0; i < entries.length; ++i) {
    var doc = entries[i][1];
    var elem = document.createElement('li');
    elem.setAttribute('id', 'document-link-' + doc.id);
    elem.className = 'list-group-item document-link';
    if(doc.id === current_document) {
      elem.classList.add('document-link-current');
    }
    elem.innerHTML =
      '<div class="d-flex justify-content-between align-items-center">' +
      '  <a class="document-link-a">' + escapeHtml(doc.name) + '</a>' +
      '</div>';
    elem.setAttribute('data-document-id', '' + doc.id);
    documents_list.insertBefore(elem, before);
    var links = elem.getElementsByTagName('a');
    linkDocument(links[0], doc.id);
  }
  if(entries.length == 0) {
    var elem = document.createElement('div');
    elem.className = 'list-group-item disabled';
    elem.textContent = gettext("There are no documents in this project yet.");
    documents_list.insertBefore(elem, before);
  }
  console.log("Documents list updated");
}

updateDocumentsList();

function addDocument(document) {
  documents['' + document.id] = document;
  if(document.id === current_document) {

    if(document.text_direction === 'RIGHT_TO_LEFT') {
      document_contents.style.direction = 'rtl';
    } else {
      document_contents.style.direction = 'ltr';
    }
  }
  updateDocumentsList();
}

function removeDocument(document_id) {
  delete documents['' + document_id];
  updateDocumentsList();
  if(current_document == document_id) {
    window.history.pushState({}, "Project", base_path + '/project/' + project_id);
    loadDocument(null);
  }
}

var document_add_modal = document.getElementById('document-add-modal');

function createDocument() {
  document.getElementById('document-add-form').reset();
  $(document_add_modal).modal();
}

function basename(filename) {
  if(filename) {
    var idx = Math.max(filename.lastIndexOf('/'), filename.lastIndexOf('\\'));
    if(idx > -1) {
      filename = filename.substring(idx + 1);
    }
  }
  return filename;
}

document.getElementById('document-add-form').addEventListener('submit', function(e) {
  e.preventDefault();
  console.log("Uploading document...");

  var form_data = new FormData();
  var name = document.getElementById('document-add-name').value;
  if(!name) {
    name = basename(document.getElementById('document-add-file').value);
    name = name.substring(0, 50);
  }
  form_data.append('name', name);
  form_data.append('description',
                   document.getElementById('document-add-description').value);
  form_data.append('file',
                   document.getElementById('document-add-file').files[0]);
  form_data.append('text_direction',
                   document.getElementById('document-add-form').elements['document-add-direction'].value);
  form_data.append('_xsrf', getCookie('_xsrf'));

  var xhr = new XMLHttpRequest();
  xhr.responseType = 'json';
  xhr.open('POST', base_path + '/api/project/' + project_id + '/document/new');
  showSpinner();
  xhr.onload = function() {
    if(xhr.status == 200) {
      $(document_add_modal).modal('hide');
      document.getElementById('document-add-form').reset();
      console.log("Document upload complete");
      var doc_id = xhr.response.created;
      var url = base_path + '/project/' + project_id + '/document/' + doc_id;
      window.history.pushState({document_id: doc_id}, "Document " + doc_id, url);
      loadDocument(doc_id);
    } else {
      console.error("Document upload failed: status", xhr.status);
      var error = null;
      try {
        error = xhr.response.error;
      } catch(e) {
      }
      if(!error) {
        error = "Status " + xhr.status;
      }
      alert(gettext("Error uploading file!") + "\n\n" + error);
    }
    hideSpinner();
  };
  xhr.onerror = function(e) {
    console.log("Document upload failed:", e);
    alert(gettext("Error uploading file!"));
    hideSpinner();
  }
  xhr.send(form_data);
});

var document_change_modal = document.getElementById('document-change-modal');

function editDocument(doc_id) {
  document.getElementById('document-change-form').reset();
  document.getElementById('document-change-id').value = '' + doc_id;
  document.getElementById('document-change-name').value = '' + documents['' + doc_id].name;
  document.getElementById('document-change-description').value = '' + documents['' + doc_id].description;
  document.getElementById('document-change-form').elements['document-change-direction'].value = documents['' + doc_id].text_direction;
  $(document_change_modal).modal();
}

document.getElementById('document-change-form').addEventListener('submit', function(e) {
  e.preventDefault();
  console.log("Changing document...");

  var update = {
    name: document.getElementById('document-change-name').value,
    description: document.getElementById('document-change-description').value,
    text_direction: document.getElementById('document-change-form').elements['document-change-direction'].value
  };
  if(!update.name || update.name.length == 0) {
    alert(gettext("Document name cannot be empty"));
    return;
  }

  var doc_id = document.getElementById('document-change-id').value;
  showSpinner();
  postJSON(
    '/api/project/' + project_id + '/document/' + doc_id,
    update
  )
  .then(function() {
    console.log("Document update posted");
    $(document_change_modal).modal('hide');
    document.getElementById('document-change-form').reset();
  })
  .catch(function(error) {
    console.error("Failed to update document:", error);
    alert(gettext("Couldn't update document!") + "\n\n" + error);
  })
  .then(hideSpinner);
});

function askConfirm(message, onOk) {
  /* Diálogo propio (JQ.confirm) en lugar del confirm() nativo del navegador */
  if(window.JQ && JQ.confirm && JQ.L) { JQ.confirm(JQ.L('Confirmar', 'Confirm'), message, JQ.L('Eliminar', 'Delete'), onOk, true); }
  else if(window.confirm(message)) { onOk(); }
}

document.getElementById('document-change-delete').addEventListener('click', function(e) {
  e.preventDefault();

  var doc_id = document.getElementById('document-change-id').value;
  askConfirm(gettext("Are you sure you want to delete the document '%(doc)s'?", {doc: documents[doc_id].name}), function() {
  console.log("Deleting document " + doc_id + "...");
  deleteURL('/api/project/' + project_id + '/document/' + doc_id)
  .then(function() {
    console.log("Document deletion posted");
    $(document_change_modal).modal('hide');
    document.getElementById('document-change-form').reset();
  })
  .catch(function(error) {
    console.error("Failed to delete document:", error);
    alert(gettext("Couldn't delete document!") + "\n\n" + error);
  });
  });
});

var tags_sorter = document.getElementById('tag-sortby');
var sortTags = ['path', 'asc'];
var tags_list = document.getElementById('tags-list');
var tags_modal_list = document.getElementById('highlight-add-tags');

function sortTagsBy(field, dir) {
  sortTags = [field, dir];
  var options = document.getElementById('tag-sortby-menu').querySelectorAll('a.dropdown-item');
  var optionSorts = [
    ['path', 'asc'],
    ['path', 'desc'],
    ['count', 'asc'],
    ['count', 'desc'],
  ];
  for(var i = 0; i < optionSorts.length; ++i) {
    if(optionSorts[i][0] === field && optionSorts[i][1] === dir) {
      options[i].classList.add('active');
    } else {
      options[i].classList.remove('active');
    }
  }
  updateTagsList();
}

function linkTag(elem, tag_path) {
  var url = base_path + '/project/' + project_id + '/highlights/' + encodeURIComponent(tag_path);
  elem.setAttribute('href', url);
  elem.addEventListener('click', function(e) {
    e.preventDefault();
    window.history.pushState({tag_path: tag_path}, "Tag " + tag_path, url);
    loadTag(tag_path);
  });
}

linkTag(document.getElementById('load-all-tags'), '');

function addTag(tag) {
  if(!('count' in tag) && tag.id in tags) {
    tag.count = tags[tag.id].count;
  } else if(!('count' in tag)) {
    tag = Object.assign({'count': 0}, tag)
  }
  tags[tag.id] = tag;
  updateTagsList();

  if(tag.id == last_added_tag){
    document.getElementById('highlight-add-tags-' + tag.id).checked = true;
  }
}

function removeTag(tag_id) {

  delete tags['' + tag_id];

  var hl_entries = Object.entries(highlights);
  for(var i = 0; i < hl_entries.length; ++i) {
    var hl = hl_entries[i][1];
    hl.tags = hl.tags.filter(function(v) { return v != tag_id; });
  }
  updateTagsList();
}

function mergeTags(tag_src, tag_dest) {
  for(var id in highlights) {
    var hl_tags = highlights[id].tags;

    if(hl_tags.includes(tag_src)) {

      var idx = hl_tags.indexOf(tag_src);
      hl_tags.splice(idx, 1);

      if(!hl_tags.includes(tag_dest)) {

        hl_tags.push(tag_dest);
      }
    }
  }
  delete tags['' + tag_src];
  updateTagsList();
}

function updateTagsList() {
  var entries = Object.entries(tags);
  var isReverse = sortTags[1] == 'desc';
  sortByKey(entries, function(e) { return e[1][sortTags[0]]; }, isReverse);

  while(tags_list.firstChild) {
    var first = tags_list.firstChild;
    if(first.classList
     && first.classList.contains('special-item-button')) {
      break;
    }
    tags_list.removeChild(first);
  }

  var tree = {};
  var before = tags_list.firstChild;
  for(var i = 0; i < entries.length; ++i) {
    var tag = entries[i][1];
    var elem = document.createElement('li');
    elem.className = 'list-group-item';
    if(current_tag !== null && tag.path.substr(0, current_tag.length) == current_tag) {
      elem.classList.add('tag-current');
    }
    elem.innerHTML =
      '<div class="d-flex justify-content-between align-items-center">' +
      '  <div class="tag-name">' +
      '    <a id="tag-link-' + tag.id + '">' + escapeHtml(tag.path) + '</a>' +
      '  </div>' +
      '  <div style="white-space: nowrap;">' +
      '    <span class="badge badge-secondary badge-pill" id="tag-' + tag.id + '-count">' + tag.count + '</span>' +
      '    <a href="javascript:editTag(' + tag.id + ');" class="btn btn-primary btn-sm">' + gettext("Edit") + '</a>' +
      '  </div>' +
      '</div>';
    tags_list.insertBefore(elem, before);
    linkTag(document.getElementById('tag-link-' + tag.id), tag.path);
  }
  if(entries.length == 0) {
    var elem = document.createElement('div');
    elem.className = 'list-group-item disabled';
    elem.textContent = gettext("There are no tags in this project yet.");
    tags_list.insertBefore(elem, before);
  }

  updateModalTagsList();

  var hl_entries = Object.entries(highlights);
  for(var i = 0; i < hl_entries.length; ++i) {
    setHighlight(hl_entries[i][1]);
  }

  console.log("Highlights updated");
}

function updateModalTagsList() {
  var entries = Object.entries(tags);

  var checked_tags = [];
  for(var i = 0; i < entries.length; ++i) {
    var id = entries[i][1].id;
    var checkbox = document.getElementById('highlight-add-tags-' + id);
    if(checkbox && checkbox.checked) {
      checked_tags.push(id);
    }
  }

  while(tags_modal_list.firstChild) {
    var first = tags_modal_list.firstChild;
    if(first.classList
     && first.classList.contains('special-item-button')) {
      break;
    }
    tags_modal_list.removeChild(first);
  }

  var searchFor = document.getElementById('highlight-search').value;
  if(searchFor.length > 0) {
    entries.forEach(function(e) {
      if(e[1].path.indexOf(searchFor) > -1) {
        e[1].searchGroup = '0';
      } else {
        e[1].searchGroup = '1';
      }
    });
  } else {
    entries.forEach(function(e) {
      delete e[1].searchGroup;
    });
  }

  sortByKey(entries, function(e) { return e[1].searchGroup + e[1].path; });

  var tree = {};
  var before = tags_modal_list.firstChild;
  for(var i = 0; i < entries.length; ++i) {
    var tag = entries[i][1];
    var elem = document.createElement('li');
    var searchHitClass = '';
    if(searchFor.length > 0) {
      if(tag.searchGroup == '0') {
        searchHitClass = 'font-weight-bold';
      } else {
        searchHitClass = 'text-muted';
      }
    }
    elem.className = 'tag-name form-check ' + searchHitClass;
    elem.innerHTML =
      '<input type="checkbox" class="form-check-input" value="' + tag.id + '" name="highlight-add-tags" id="highlight-add-tags-' + tag.id + '" />' +
      '<label for="highlight-add-tags-' + tag.id + '" class="form-check-label ">' + escapeHtml(tag.path) + '</label>';
    tags_modal_list.insertBefore(elem, before);
  }
  if(entries.length == 0) {
    var elem = document.createElement('li');
    elem.textContent = gettext("no tags");
    tags_modal_list.insertBefore(elem, before);
  }

  for(var i = 0; i < checked_tags.length; ++i) {
    document.getElementById('highlight-add-tags-' + checked_tags[i]).checked = true;
  }

  console.log("Tags list updated");
}

var highlightSearch = document.getElementById('highlight-search');
highlightSearch.addEventListener('input', function(e) {
  updateModalTagsList();
});
highlightSearch.addEventListener('keypress', function(e) {
  if(e.key === 'Enter') {

    if(highlightSearch.value.length > 0) {

      e.preventDefault();

      var checkbox = document.getElementById('highlight-add-tags').querySelector('.form-check.font-weight-bold input');
      if(checkbox) {
        checkbox.checked = !checkbox.checked;

        highlightSearch.value = '';
        updateModalTagsList();
      }
    }
  }
});

function highlightModalReset() {
  document.getElementById('highlight-add-form').reset();
  updateModalTagsList();
}

updateTagsList();

function updateTagCount(id, delta) {
  var tag = tags['' + id];
  tag.count += delta;
  var elem = document.getElementById('tag-' + id + '-count');
  elem.textContent = tag.count;
}

var tag_add_modal = document.getElementById('tag-add-modal');

$(tag_add_modal).on('shown.bs.modal', function() {
  document.getElementById('tag-add-path').focus();
});

function createTag() {
  document.getElementById('tag-add-form').reset();
  document.getElementById('tag-add-id').value = '';
  document.getElementById('tag-add-label-new').style.display = '';
  document.getElementById('tag-add-label-change').style.display = 'none';
  document.getElementById('tag-add-cancel').style.display = '';
  document.getElementById('tag-add-delete').style.display = 'none';
  document.getElementById('tag-add-merge').style.display = 'none';
  $(tag_add_modal).modal();
}

function editTag(tag_id) {
  document.getElementById('tag-add-form').reset();
  document.getElementById('tag-add-id').value = '' + tag_id;
  document.getElementById('tag-add-path').value = tags['' + tag_id].path;
  document.getElementById('tag-add-description').value = tags['' + tag_id].description;
  document.getElementById('tag-add-label-new').style.display = 'none';
  document.getElementById('tag-add-label-change').style.display = '';
  document.getElementById('tag-add-cancel').style.display = 'none';
  document.getElementById('tag-add-delete').style.display = '';
  document.getElementById('tag-add-merge').style.display = '';
  $(tag_add_modal).modal();
}

document.getElementById('tag-add-form').addEventListener('submit', function(e) {
  e.preventDefault();

  var tag_id = document.getElementById('tag-add-id').value;
  if(tag_id) {
    tag_id = parseInt(tag_id);
  } else {
    tag_id = null;
  }
  var tag_path = document.getElementById('tag-add-path').value;
  if(!tag_path) {
    alert(gettext("Invalid tag name"));
    return;
  }
  var req;
  if(tag_id !== null) {
    console.log("Posting update for tag " + tag_id);
    req = postJSON(
      '/api/project/' + project_id + '/tag/' + tag_id,
      {path: tag_path,
       description: document.getElementById('tag-add-description').value}
    );
  } else {
    console.log("Posting new tag");
    req = postJSON(
      '/api/project/' + project_id + '/tag/new',
      {path: tag_path,
       description: document.getElementById('tag-add-description').value}
    );
  }
  showSpinner();
  req.then(function(reply) {
    console.log("Tag posted");

    var tag_checkbox = document.getElementById('highlight-add-tags-' + reply.id);
    if(tag_checkbox) {
      tag_checkbox.checked = true;
    }
    last_added_tag = reply.id;

    $(tag_add_modal).modal('hide');
    document.getElementById('tag-add-form').reset();
  })
  .catch(function(error) {
    console.error("Failed to create tag:", error);
    alert(gettext("Couldn't create tag!") + "\n\n" + error);
  })
  .then(hideSpinner);
});

document.getElementById('tag-add-delete').addEventListener('click', function(e) {
  var tag_id = document.getElementById('tag-add-id').value;
  if(tag_id) {
    e.preventDefault();
    askConfirm(gettext("Are you sure you want to delete the tag '%(tag)s'?", {tag: tags[tag_id].path}) +
       (tags[tag_id].count ? " " + gettext("It will be removed from %(n)s highlights. The highlighted text stays.", {n: tags[tag_id].count}) : ""), function() {
    tag_id = parseInt(tag_id);
    console.log("Posting tag " + tag_id + " deletion");
    deleteURL(
      '/api/project/' + project_id + '/tag/' + tag_id
    )
    .then(function() {
      $(tag_add_modal).modal('hide');
      document.getElementById('tag-add-form').reset();
    })
    .catch(function(error) {
      console.error("Failed to delete tag:", error);
      alert(gettext("Couldn't delete tag!") + "\n\n" + error);
    });
    });
  }
});

document.getElementById('tag-add-merge').addEventListener('click', function(e) {
  e.preventDefault();

  var tag_id = document.getElementById('tag-add-id').value;
  if(!tag_id)
    return;
  tag_id = parseInt(tag_id);

  document.getElementById('tag-merge-form').reset();

  document.getElementById('tag-merge-src-id').value = '' + tag_id;
  document.getElementById('tag-merge-src-name').value = tags['' + tag_id].path;

  var target = document.getElementById('tag-merge-dest');
  target.innerHTML = '';

  var entries = Object.entries(tags);
  sortByKey(entries, function(e) { return e[1].path; });
  for(var i = 0; i < entries.length; ++i) {
    if(entries[i][0] == '' + tag_id) {

      continue;
    }
    var option = document.createElement('option');
    option.setAttribute('value', entries[i][0]);
    option.innerText = entries[i][1].path;
    target.appendChild(option);
  }

  $(document.getElementById('tag-merge-modal')).modal();
});

document.getElementById('tag-merge-form').addEventListener('submit', function(e) {
  e.preventDefault();

  var tag_src = document.getElementById('tag-merge-src-id').value;
  if(!tag_src)
    return;
  tag_src = parseInt(tag_src);

  var tag_dest = document.getElementById('tag-merge-dest').value;
  if(!tag_dest)
    return;
  tag_dest = parseInt(tag_dest);

  console.log(
    "Merging tag " + tag_src + " (" + tags['' + tag_src].path +
    ") into tag " + tag_dest + " (" + tags['' + tag_dest].path + ")");
  showSpinner();
  postJSON(
    '/api/project/' + project_id + '/tag/merge',
    {src: tag_src, dest: tag_dest}
  )
  .then(function() {
    console.log("Tag merge posted");
    $(document.getElementById('tag-merge-modal')).modal('hide');
  })
  .catch(function(error) {
    console.error("Failed to merge tags:", error);
    alert(gettext("Couldn't merge tags!") + "\n\n" + error);
  })
  .then(hideSpinner);
});

function setHighlight(highlight) {
  var id = '' + highlight.id;
  if(highlights[id]) {
    removeHighlight(id);
  }
  highlights[id] = highlight;
  var tag_names = highlight.tags.map(function(id) { return tags[id].path; });
  sortByKey(tag_names, function(path) { return path; });
  tag_names = tag_names.join(", ");
  try {
    highlightSelection([highlight.start_offset, highlight.end_offset], id, editHighlight, tag_names);
    console.log("Highlight set:", highlight);
  } catch(error) {
    console.error(
      "Error setting highlight ", highlight.id, " ", [highlight.start_offset, highlight.end_offset],
      ":", error,
    );
  }
}

function removeHighlight(id) {
  id = '' + id;
  if(!highlights[id]) {
    return;
  }

  delete highlights[id];
  console.log("Highlight removed:", id);

  var elements = document.getElementsByClassName('highlight-' + id);
  for(var i = 0; i < elements.length; ++i) {

    var node = elements[i];
    while(node.firstChild) {
      node.parentNode.insertBefore(node.firstChild, node);
    }
    node.parentNode.removeChild(node);
  }
}

var highlight_add_modal = document.getElementById('highlight-add-modal');

function selectionChanged() {
  current_selection = describeSelection();
  var hlinfo = document.getElementById('hlinfo');
  if(current_selection !== null) {
    var current_range = window.getSelection().getRangeAt(0);
    if(current_range.toString().match(onlyWhitespace)) {
      hlinfo.style.display = 'none';
    } else if(current_range.endOffset > 0) {
      var last_char_range = document.createRange();
      last_char_range.setStart(current_range.endContainer, current_range.endOffset - 1);
      last_char_range.setEnd(current_range.endContainer, current_range.endOffset);
      var rect = last_char_range.getClientRects().item(0);
      var scrollPos = getScrollPos();
      hlinfo.style.left = ((rect.x || rect.left) + rect.width) + 'px';
      hlinfo.style.top = ((rect.y || rect.top) + rect.height + scrollPos.y + 20) + 'px';
      hlinfo.style.display = 'block';
    } else {

    }
  } else {
    hlinfo.style.display = 'none';
  }
}
document.addEventListener('selectionchange', selectionChanged);

function createHighlight(selection) {
  document.getElementById('highlight-add-id').value = '';
  document.getElementById('highlight-add-start').value = selection[0];
  document.getElementById('highlight-add-end').value = selection[1];
  highlightModalReset();
  $(highlight_add_modal).modal();
  document.getElementById('highlight-search').focus();
}

var newtag_key = gettext('n');

document.addEventListener('keyup', function(e) {
  if(event.key == newtag_key && current_selection !== null) {
    createHighlight(current_selection);
  }
});

function editHighlight() {
  highlightModalReset();
  var id = this.getAttribute('data-highlight-id');
  document.getElementById('highlight-add-id').value = id;
  document.getElementById('highlight-add-start').value = highlights[id].start_offset;
  document.getElementById('highlight-add-end').value = highlights[id].end_offset;
  var hl_tags = highlights['' + id].tags;
  for(var i = 0; i < hl_tags.length; ++i) {
    document.getElementById('highlight-add-tags-' + hl_tags[i]).checked = true;
  }
  $(highlight_add_modal).modal();
  document.getElementById('highlight-search').focus();
}

document.getElementById('highlight-add-form').addEventListener('submit', function(e) {
  e.preventDefault();
  var highlight_id = document.getElementById('highlight-add-id').value;
  var selection = [
    parseInt(document.getElementById('highlight-add-start').value),
    parseInt(document.getElementById('highlight-add-end').value)
  ];
  var hl_tags = [];
  var entries = Object.entries(tags);
  for(var i = 0; i < entries.length; ++i) {
    var id = entries[i][1].id;
    if(document.getElementById('highlight-add-tags-' + id).checked) {
      hl_tags.push(id);
    }
  }
  var req;
  if(highlight_id) {
    console.log("Posting update for highlight " + highlight_id);
    req = postJSON(
      '/api/project/' + project_id + '/document/' + current_document + '/highlight/' + highlight_id,
      {start_offset: selection[0],
       end_offset: selection[1],
       tags: hl_tags}
    );
  } else {
    console.log("Posting new highlight");
    req = postJSON(
      '/api/project/' + project_id + '/document/' + current_document + '/highlight/new',
      {start_offset: selection[0],
       end_offset: selection[1],
       tags: hl_tags}
    );
  }
  showSpinner();
  req.then(function() {
    console.log("Highlight posted");
    $(highlight_add_modal).modal('hide');
    highlightModalReset();
  })
  .catch(function(error) {
    console.error("Failed to create highlight:", error);
    alert(gettext("Couldn't create highlight!") + "\n\n" + error);
  })
  .then(hideSpinner);
});

document.getElementById('highlight-delete').addEventListener('click', function() {
  var highlight_id = document.getElementById('highlight-add-id').value;
  if(highlight_id) {
    var deleted_hl = highlights['' + highlight_id];
    highlight_id = parseInt(highlight_id);
    console.log("Posting highlight " + highlight_id + " deletion");
    deleteURL(
      '/api/project/' + project_id + '/document/' + current_document + '/highlight/' + highlight_id
    )
    .then(function() {
      $(highlight_add_modal).modal('hide');
      highlightModalReset();
      if(window.jqOfferUndoHighlight) { window.jqOfferUndoHighlight(deleted_hl); }
    })
    .catch(function(error) {
      console.error("Failed to delete highlight:", error);
      alert(gettext("Couldn't delete highlight!") + "\n\n" + error);
    });
  }
});

function addMember(login, privileges) {
  members[login] = {privileges: privileges};
}

function removeMember(login) {
  delete members[login];
}

var members_modal = document.getElementById('members-modal');
var members_initial = {};
var members_displayed = {};

function _memberRow(login, user, can_edit, is_self) {
  var elem = document.createElement('div');
  elem.className = 'row members-item';
  elem.innerHTML =
    '<div class="col-md-4">' +
    '  <p class="members-item-login">' + login + '</p>' +
    '</div>' +
    '<div class="col-md-4 form-group">' +
    '  <select class="form-control"' + (can_edit?'':' disabled') + '>' +
    '    <option value="ADMIN">' + gettext("Full permissions") + '</option>' +
    '    <option value="MANAGE_DOCS">' + gettext("Can't change collaborators / delete project") + '</option>' +
    '    <option value="TAG">' + gettext("View & make changes") + '</option>' +
    '    <option value="READ">' + gettext("View only") + '</option>' +
    '  </select>' +
    '</div>' +
    (is_self?
    '<button type="button" class="btn btn-danger col-md-4 form-group">Leave project</button>'
    :
    '<button type="button" class="btn btn-danger col-md-4 form-group"' + (can_edit?'':' disabled') + '>Remove collaborator</button>'
    );

  [].forEach.call(elem.querySelectorAll('option'), function(e) {
    if(e.value == user.privileges) {
      e.selected = true;
    }
  });

  elem.querySelector('button').addEventListener('click', function() {
    elem.parentNode.removeChild(elem);
    delete members_displayed[login];
  });

  return elem;
}

function showMembers() {
  document.getElementById('members-add').reset();

  can_edit = members[user_login].privileges == 'ADMIN';

  if(can_edit) {
    document.getElementById('members-add-fields').removeAttribute('disabled');
  } else {
    document.getElementById('members-add-fields').setAttribute('disabled', 1);
  }

  var entries = Object.entries(members);
  sortByKey(entries, function(e) { return e[0]; });
  console.log(
    "Members:",
    entries.map(function(e) { return e[0] + " (" + e[1].privileges + ")"; })
    .join(", ")
  );

  var current_members = document.getElementById('members-current');
  current_members.innerHTML = '';

  for(var i = 0; i < entries.length; ++i) {
    var login = entries[i][0];
    var user = entries[i][1];
    var elem = _memberRow(login, user, can_edit, login == user_login);

    current_members.appendChild(elem);
  }

  members_initial = Object.assign({}, members);
  members_displayed = Object.assign({}, members);

  $(members_modal).modal();
}

document.getElementById('members-add').addEventListener('submit', function(e) {
  e.preventDefault();

  var login = document.getElementById('member-add-name').value.toLowerCase();
  if(!login) { return; }
  var privileges = document.getElementById('member-add-privileges').value;

  if(login in members_displayed) {
    alert(gettext("Already a member!"));
    document.getElementById('members-add').reset();
    return;
  }
  postJSON(
    '/api/check_user',
    {login: login}
  )
  .then(function(result) {
    if(result.exists) {

      var elem = _memberRow(login, {privileges: privileges});
      var current_members = document.getElementById('members-current');
      current_members.insertBefore(elem, current_members.firstChild);
      members_displayed[login] = true;

      document.getElementById('members-add').reset();
    } else {
      alert(gettext("This user doesn't exist!"));
    }
  })
});

function sendMembersPatch() {
  var patch = {};

  var members_before = Object.assign({}, members_initial);

  var rows = document.getElementById('members-current').querySelectorAll('.members-item');
  for(var i = 0; i < rows.length; ++i) {
    var row = rows[i];
    var login = row.querySelector('.members-item-login').textContent;
    var privileges = row.querySelector('select').value;

    if(!members_before[login] || members_before[login].privileges != privileges) {
      patch[login] = {privileges: privileges};
    }

    delete members_before[login];
  }

  var entries = Object.entries(members_before);
  for(var i = 0; i < entries.length; ++i) {
    patch[entries[i][0]] = null;
  }

  console.log("Patching members list");
  showSpinner();
  patchJSON(
    '/api/project/' + project_id + '/members',
    patch
  )
  .then(function() {
    console.log("Members list patched");
    $(members_modal).modal('hide');
  })
  .catch(function(error) {
    console.error("Failed to patch members list:", error);
    alert(gettext("Couldn't update collaborators!") + "\n\n" + error);
  })
  .then(hideSpinner);

  members_initial = {};
}

document.getElementById('members-submit').addEventListener('click', function(e) {
  e.preventDefault();
  sendMembersPatch();
});

document.getElementById('members-current').addEventListener('submit', function(e) {
  e.preventDefault();
  sendMembersPatch();
});

var document_contents = document.getElementById('document-contents');
var export_button = document.getElementById('export-button');

function loadDocument(document_id) {
  if(document_id === null) {
    document_contents.style.direction = 'ltr';
    document_contents.innerHTML = '<p style="font-style: oblique; text-align: center;">' + gettext("Load a document on the left") + '</p>';
    return;
  }
  showSpinner();
  var info = getJSON(
    '/api/project/' + project_id + '/document/' + document_id
  );
  var contents = getJSON(
    '/api/project/' + project_id + '/document/' + document_id + '/contents'
  );
  Promise.all([info, contents])
  .then(function(results) {
    var info = results[0];
    var contents = results[1];
    document_contents.innerHTML = '';
    highlights = {};
    chunk_offsets = [];
    for(var i = 0; i < contents.contents.length; ++i) {
      var chunk = contents.contents[i];
      var elem = document.createElement('div');
      elem.setAttribute('id', 'doc-offset-' + chunk.offset);
      elem.innerHTML = chunk.contents;
      document_contents.appendChild(elem);
      chunk_offsets.push(chunk.offset);
    }
    if(info.text_direction === 'RIGHT_TO_LEFT') {
      document_contents.style.direction = 'rtl';
    } else {
      document_contents.style.direction = 'ltr';
    }
    current_document = document_id;

    var document_links = document.getElementsByClassName('document-link-current');
    for(var i = document_links.length - 1; i >= 0; --i) {
      document_links[i].classList.remove('document-link-current');
    }
    var document_link = document.getElementById('document-link-' + current_document);
    if(document_link) {
      document_link.classList.add('document-link-current');
    }

    current_tag = null;
    var tag_links = document.getElementsByClassName('tag-current');
    for(var i = tag_links.length - 1; i >= 0; --i) {
      tag_links[i].classList.remove('tag-current');
    }
    console.log("Loaded document", document_id);
    for(var i = 0; i < info.highlights.length; ++i) {
      setHighlight(info.highlights[i]);
    }
    console.log("Loaded " + info.highlights.length + " highlights");

    export_button.style.display = '';
    var items = export_button.getElementsByClassName('dropdown-item');
    for(var i = 0; i < items.length; ++i) {
      var ext = items[i].getAttribute('data-extension');
      if(items[i].getAttribute('data-document') !== 'false') {
        items[i].setAttribute(
          'href',
          base_path + '/project/' + project_id + '/export/document/' + document_id + '.' + ext,
        );
        items[i].style.display = '';
      } else {
        items[i].style.display = 'none';
      }
    }

    window.setTimeout(function() { window.scrollTo(0, 0); }, 0);
  })
  .catch(function(error) {
    console.error("Failed to load document:", error);
    alert(gettext("Error loading document!") + "\n\n" + error);
  })
  .then(hideSpinner);
}

var tag_filter = {and: [], or: [], not: []};
var TAG_FILTER_MODES = ['off', 'and', 'or', 'not'];

function tagFilterQuery() {
  var q = '';
  ['and', 'or', 'not'].forEach(function(mode) {
    tag_filter[mode].forEach(function(path) {
      q += '&' + mode + '=' + encodeURIComponent(path);
    });
  });
  return q;
}

function tagFilterMode(path) {
  for(var i = 1; i < TAG_FILTER_MODES.length; ++i) {
    if(tag_filter[TAG_FILTER_MODES[i]].indexOf(path) !== -1) {
      return TAG_FILTER_MODES[i];
    }
  }
  return 'off';
}

function setTagFilterMode(path, mode) {
  ['and', 'or', 'not'].forEach(function(m) {
    tag_filter[m] = tag_filter[m].filter(function(p) { return p !== path; });
  });
  if(mode !== 'off') {
    tag_filter[mode].push(path);
  }
}

function tagFilterActive() {
  return tag_filter.and.length + tag_filter.or.length + tag_filter.not.length > 0;
}

function buildTagFilterBar() {
  var bar = document.createElement('div');
  bar.className = 'tag-filter-bar';
  var paths = Object.keys(tags).map(function(id) { return tags[id].path; });
  paths.sort();
  if(paths.length === 0) {
    return bar;
  }

  var head = document.createElement('div');
  head.className = 'tag-filter-head';
  var title = document.createElement('strong');
  title.textContent = gettext("Filter by tags");
  head.appendChild(title);
  var legend = document.createElement('span');
  legend.className = 'tag-filter-legend';
  legend.innerHTML = '<i class="tf-and">+</i> ' + gettext("must have") +
    ' <i class="tf-or">?</i> ' + gettext("any of") +
    ' <i class="tf-not">&minus;</i> ' + gettext("exclude");
  head.appendChild(legend);
  if(tagFilterActive()) {
    var clear = document.createElement('a');
    clear.href = '#';
    clear.className = 'tag-filter-clear';
    clear.textContent = gettext("Clear filters");
    clear.addEventListener('click', function(e) {
      e.preventDefault();
      tag_filter = {and: [], or: [], not: []};
      loadTag(current_tag, 1);
    });
    head.appendChild(clear);
  }
  bar.appendChild(head);

  var chips = document.createElement('div');
  chips.className = 'tag-filter-chips';
  var symbols = {off: '', and: '+ ', or: '? ', not: '− '};
  paths.forEach(function(path) {
    var chip = document.createElement('button');
    chip.type = 'button';
    var mode = tagFilterMode(path);
    chip.className = 'tag-chip tag-chip-' + mode;
    chip.textContent = symbols[mode] + path;
    chip.addEventListener('click', function() {
      var next = TAG_FILTER_MODES[(TAG_FILTER_MODES.indexOf(tagFilterMode(path)) + 1) % TAG_FILTER_MODES.length];
      setTagFilterMode(path, next);
      loadTag(current_tag, 1);
    });
    chips.appendChild(chip);
  });
  bar.appendChild(chips);
  return bar;
}

function loadTag(tag_path, page) {
  if(page === undefined) {
    page = 1;
  }
  showSpinner();
  getJSON(
    '/api/project/' + project_id + '/highlights/' + encodeURIComponent(tag_path) + '?page=' + page + tagFilterQuery()
  )
  .then(function(result) {
    console.log("Loaded highlights for tag", tag_path || "''");
    document_contents.style.direction = 'ltr';
    current_tag = tag_path;
    current_document = null;
    var document_links = document.getElementsByClassName('document-link-current');
    for(var i = document_links.length - 1; i >= 0; --i) {
      document_links[i].classList.remove('document-link-current');
    }

    document_contents.innerHTML = '';
    highlights = {};
    document_contents.appendChild(buildTagFilterBar());
    for(var i = 0; i < result.highlights.length; ++i) {
      var hl = result.highlights[i];
      var content = document.createElement('div');
      if(hl.text_direction === 'RIGHT_TO_LEFT') {
        content.style.direction = 'rtl';
      } else {
        content.style.direction = 'ltr';
      }
      content.innerHTML = result.highlights[i].content;
      var elem = document.createElement('div');
      elem.className = 'highlight-entry';
      elem.setAttribute('id', 'highlight-entry-' + hl.id);
      elem.appendChild(content);
      elem.appendChild(document.createTextNode(' '));

      var doclink = document.createElement('a');
      doclink.className = 'badge badge-light';
      doclink.textContent = documents['' + hl.document_id].name;
      linkDocument(doclink, hl.document_id);
      elem.appendChild(doclink);
      elem.appendChild(document.createTextNode(' '));

      var tag_names = hl.tags.map(function(tag) { return tags['' + tag].path; });
      tag_names.sort();
      for(var j = 0; j < tag_names.length; ++j) {
        if(j > 0) {
          elem.appendChild(document.createTextNode(' '));
        }
        var taglink = document.createElement('a');
        taglink.className = 'badge badge-dark';
        taglink.textContent = tag_names[j];
        linkTag(taglink, taglink.textContent);
        elem.appendChild(taglink);
      }

      document_contents.appendChild(elem);
    }
    if(result.highlights.length == 0) {
      var empty = document.createElement('p');
      empty.style.cssText = 'font-style: oblique; text-align: center;';
      empty.textContent = gettext("No highlights with this tag yet.");
      document_contents.appendChild(empty);
    }

    function makePageLink(page_nb, label, current, enabled) {
      var item;
      if(current) {
        item = document.createElement('li');
        item.className = 'page-item active';
        item.innerHTML = '<span class="page-link">' + label + '<span class="sr-only">(current)</span></span>';
      } else if(!enabled) {
        item = document.createElement('li');
        item.className = 'page-item disabled';
        item.innerHTML = '<span class="page-link">' + label + '</span>';
      } else {
        item = document.createElement('li');
        item.className = 'page-item';
        var link = document.createElement('a');
        link.className = 'page-link';
        link.setAttribute('href', '#');
        link.innerText = label;
        link.addEventListener('click', function(e) {
          e.preventDefault();
          loadTag(tag_path, page_nb);
        });
        item.appendChild(link);
      }
      return item;
    }
    if(result.pages > 1 || page !== 1) {
      if(result.pages === undefined && page !== 1) {
        result.pages = 1;
      }
      pagination = document.createElement('nav');
      pagination.setAttribute('aria-label', "Page navigation");
      var pagination_ul = document.createElement('ul');
      pagination_ul.className = 'pagination justify-content-center';
      var min_page = Math.max(2, page - 2);
      var max_page = Math.min(result.pages - 1, page + 2);

      pagination_ul.appendChild(makePageLink(page - 1, "Previous", false, page > 1));

      pagination_ul.appendChild(makePageLink(1, 1, 1 === page, 1 !== page));

      if(min_page > 2) {
        pagination_ul.appendChild(makePageLink(page, "...", false, false));
      }

      for(var i = min_page; i <= max_page; ++i) {
        pagination_ul.appendChild(makePageLink(i, i, i === page, i !== page));
      }

      if(max_page < result.pages - 1) {
        pagination_ul.appendChild(makePageLink(page, "...", false, false));
      }

      pagination_ul.appendChild(makePageLink(result.pages, result.pages, result.pages === page, result.pages !== page));

      pagination_ul.appendChild(makePageLink(page + 1, "Next", false, page < result.pages));

      pagination.appendChild(pagination_ul);
      document_contents.appendChild(pagination);
    }

    updateTagsList();

    export_button.style.display = '';
    var items = export_button.getElementsByClassName('dropdown-item');
    for(var i = 0; i < items.length; ++i) {
      var ext = items[i].getAttribute('data-extension');
      if(items[i].getAttribute('data-highlights') !== 'false') {
        items[i].setAttribute(
          'href',
          base_path + '/project/' + project_id + '/export/highlights/' + encodeURIComponent(tag_path) + '.' + ext,
        );
        items[i].style.display = '';
      } else {
        items[i].style.display = 'none';
      }
    }

    window.setTimeout(function() { window.scrollTo(0, 0); }, 0);
  })
  .catch(function(error) {
    console.error("Failed to load tag highlights:", error);
    alert(gettext("Error loading tag highlights!") + "\n\n" + error);
  })
  .then(hideSpinner);
}

setTimeout(
  function() {
    var _document_url = new RegExp('^' + escapeRegExp(base_path) + '/project/([0-9]+)/document/([0-9]+)');

    var m = window.location.pathname.match(_document_url);
    if(m) {
      loadDocument(parseInt(m[2]));
    }

    var _tag_url = new RegExp('^' + escapeRegExp(base_path) + '/project/([0-9]+)/highlights/([^/]*)');
    m = window.location.pathname.match(_tag_url);
    if(m) {
      loadTag(decodeURIComponent(m[2]));
    }
  },
  0,
);

window.onpopstate = function(e) {
  if(e.state) {
    if(e.state.document_id !== undefined) {
      loadDocument(e.state.document_id);
    } else if(e.state.tag_path !== undefined) {
      loadTag(e.state.tag_path);
    } else {
      loadDocument(null);
    }
  } else {
    loadDocument(null);
  }
};

var windowLastActive = new Date();
if(document.hasFocus()) {
  windowLastActive = null;
}

window.addEventListener('focus', function() {

  windowLastActive = null;
  maybeResumePolling();
});
window.addEventListener('mousemove', function() {
  if(windowLastActive !== null) {

    windowLastActive = new Date();
    maybeResumePolling();
  }
});
window.addEventListener('blur', function() {

  windowLastActive = new Date();
});

var lastPoll = null;
var polling = true;

function maybeResumePolling() {
  if(!polling) {
    longPollForEvents();
  }
}

function longPollForEvents() {

  if(windowLastActive !== null && (new Date() - windowLastActive > 600000)) {
    console.log("Browser window inactive, stop polling");
    polling = false;
    return;
  }

  polling = true;
  lastPoll = Date.now();
  getJSON(
    '/api/project/' + project_id + '/events',
    {version: version, from: last_event}
  )
  .then(function(result) {
    if(result.reload) {
      console.log("Server sent signal to reload");
      window.location.reload();
      return;
    }
    for(var i = 0; i < result.events.length; ++i) {
      var event = result.events[i];
      if(event.type === 'project_meta') {
        setProjectMetadata({
          project_name: event.project_name,
          description: event.description
        });
      } else if(event.type === 'document_add') {
        addDocument({
          id: event.document_id,
          name: event.document_name,
          description: event.description,
          text_direction: event.text_direction
        });
      } else if(event.type === 'document_delete') {
        removeDocument(event.document_id);
      } else if(event.type === 'highlight_add') {
        if(event.document_id === current_document) {
          setHighlight({
            id: event.highlight_id,
            start_offset: event.start_offset,
            end_offset: event.end_offset,
            tags: event.tags
          });
        }
      } else if(event.type === 'highlight_delete') {
        removeHighlight(event.highlight_id);
      } else if(event.type === 'tag_add') {
        addTag({
          id: event.tag_id,
          path: event.tag_path,
          description: event.description
        });
      } else if(event.type === 'tag_delete') {
        removeTag(event.tag_id);
      } else if(event.type === 'tag_merge') {
        mergeTags(event.src_tag_id, event.dest_tag_id);
      } else if(event.type === 'member_add') {
        addMember(event.member, event.privileges);
      } else if(event.type === 'member_remove') {
        removeMember(event.member);
      }

      if('tag_count_changes' in event) {
        var entries = Object.entries(event.tag_count_changes);
        for(var i = 0; i < entries.length; ++i) {
          updateTagCount(entries[i][0], entries[i][1]);
        }
      }
      last_event = event.id;
    }

    setTimeout(longPollForEvents, 1);
  }, function(error) {
    console.error("Polling failed:", error);
    if(error instanceof ApiError && error.status == 403) {
      alert(gettext("It appears that you have been logged out."));
      window.location = '/';
    } else if(error instanceof ApiError && error.status == 404) {
      alert(gettext("You can no longer access this project."));
      window.location = '/';
    } else {
      setTimeout(longPollForEvents, Math.max(1, 5000 + lastPoll - Date.now()));
    }
  })
  .catch(function(error) {
    console.error("Polling function error:", error);
  });
}

(function() {
  /* Zoom del TEXTO: Ctrl + rueda, Ctrl + «+», Ctrl + «−» y Ctrl + 0 (tamaño normal).
     Solo cambia el tamaño de la letra del documento abierto y del diario: la hoja, los paneles, la barra y el margen de
     códigos se quedan donde están (el ancho de la hoja no depende del zoom, el texto simplemente se reajusta).
     El zoom de toda la interfaz es otro: Ctrl + Alt + «+» / «−» / 0 (joaqda-panels.js).
     Fuera de las zonas de texto, Ctrl + rueda no hace nada: así el navegador nunca amplía la ventana entera. */
  var KEY = 'joaqda-doc-font-scale';
  var MIN = 0.7, MAX = 2.2;
  var scale = 1;
  var badge = document.getElementById('jq-zoom-level');
  var badgeTimer = null;
  try {
    var stored = parseFloat(window.localStorage.getItem(KEY));
    if (stored >= MIN && stored <= MAX) {
      scale = stored;
    }
  } catch (e) {}
  function apply(announce) {
    document.documentElement.style.setProperty('--doc-font-scale', scale);
    try { window.localStorage.setItem(KEY, scale); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent('jq:doczoom', {detail: scale})); } catch (e) {}
    if (announce && badge) {
      badge.textContent = Math.round(scale * 100) + ' %';
      badge.hidden = false;
      clearTimeout(badgeTimer);
      badgeTimer = setTimeout(function() { badge.hidden = true; }, 1200);
    }
    if (announce && window.JQ && window.JQ.toast && document.body.classList.contains('jq-journal-open')) {
      window.JQ.toast((window.JQ.ES ? 'Tamaño del texto: ' : 'Text size: ') + Math.round(scale * 100) + ' %');
    }
  }
  function change(delta) {
    scale = Math.min(MAX, Math.max(MIN, Math.round((scale + delta) * 100) / 100));
    apply(true);
  }
  /* ¿hay texto que ampliar en el sitio donde está el cursor? (visor de documentos o diario) */
  function textZone(t) { return !!(t && t.closest && t.closest('.jq-reader, .jq-journal, .modal-body')); }

  document.addEventListener('wheel', function(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) { return; }
    e.preventDefault();                                   /* nunca zoom del navegador sobre toda la ventana */
    if (!textZone(e.target) || document.querySelector('.modal.show')) { return; }
    change(Math.max(-0.2, Math.min(0.2, -e.deltaY * 0.001)));
  }, {passive: false});

  document.addEventListener('keydown', function(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) { return; }
    var plus = e.key === '+' || e.key === '=', minus = e.key === '-' || e.key === '_', zero = e.key === '0';
    if (!plus && !minus && !zero) { return; }
    e.preventDefault();                                   /* ni siquiera dentro de un cuadro de texto: es zoom, no una letra */
    if (document.querySelector('.modal.show')) { return; }
    if (plus) { change(0.1); } else if (minus) { change(-0.1); } else { scale = 1; apply(true); }
  }, true);

  /* Para los botones − / 100 % / + de la barra del visor */
  window.jqDocZoom = {
    change: change,
    reset: function() { scale = 1; apply(true); },
    get: function() { return scale; }
  };

  apply(false);
})();

function escapeHtml(text) {
  var d = document.createElement('div');
  d.textContent = text;
  return d.innerHTML;
}

function searchProject(query) {
  showSpinner();
  getJSON('/api/project/' + project_id + '/search?q=' + encodeURIComponent(query))
  .then(function(result) {
    current_document = null;
    current_tag = null;
    var links = document.getElementsByClassName('document-link-current');
    for(var i = links.length - 1; i >= 0; --i) {
      links[i].classList.remove('document-link-current');
    }
    document_contents.style.direction = 'ltr';
    document_contents.innerHTML = '';
    highlights = {};
    var head = document.createElement('h5');
    head.className = 'search-title';
    head.textContent = gettext("Search results for") + ' "' + query + '"';
    document_contents.appendChild(head);
    if(result.results.length === 0) {
      var none = document.createElement('p');
      none.style.cssText = 'font-style: oblique; text-align: center;';
      none.textContent = gettext("No results.");
      document_contents.appendChild(none);
    }
    var last_doc = null;
    result.results.forEach(function(r) {
      if(r.document_id !== last_doc) {
        last_doc = r.document_id;
        var doc_head = document.createElement('div');
        doc_head.className = 'search-doc';
        var a = document.createElement('a');
        a.textContent = r.document_name;
        linkDocument(a, r.document_id);
        a.addEventListener('click', function() {

          var tries = 0;
          var timer = window.setInterval(function() {
            if(current_document === r.document_id || ++tries > 40) {
              window.clearInterval(timer);
              try { window.find(query, false, false, true); } catch(e) {}
            }
          }, 100);
        });
        doc_head.appendChild(a);
        document_contents.appendChild(doc_head);
      }
      var item = document.createElement('div');
      item.className = 'search-hit';
      item.innerHTML = escapeHtml(r.before) + '<mark>' + escapeHtml(r.match) + '</mark>' + escapeHtml(r.after);
      document_contents.appendChild(item);
    });
    if(result.truncated) {
      var more = document.createElement('p');
      more.className = 'search-more';
      more.textContent = gettext("Too many results; showing the first ones. Try a more specific search.");
      document_contents.appendChild(more);
    }
    updateTagsList();
    export_button.style.display = 'none';
    window.setTimeout(function() { window.scrollTo(0, 0); }, 0);
  })
  .catch(function(error) {
    console.error("Search failed:", error);
    alert(gettext("Error searching!") + "\n\n" + error);
  })
  .then(hideSpinner);
}

document.getElementById('search-form').addEventListener('submit', function(e) {
  e.preventDefault();
  var q = document.getElementById('search-input').value.trim();
  if(q.length >= 2) {
    searchProject(q);
  }
});

var memos = {};
var memos_list = document.getElementById('memos-list');
var current_memo = null;

function memoLinkLabel(memo) {
  if(memo.document_id !== null && ('' + memo.document_id) in documents) {
    return documents['' + memo.document_id].name;
  }
  if(memo.tag_id !== null && ('' + memo.tag_id) in tags) {
    return tags['' + memo.tag_id].path;
  }
  return null;
}

function renderMemosList() {
  memos_list.innerHTML = '';
  var ids = Object.keys(memos).sort(function(a, b) {
    return memos[b].updated < memos[a].updated ? -1 : (memos[b].updated > memos[a].updated ? 1 : 0);
  });
  if(ids.length === 0) {
    var li = document.createElement('li');
    li.className = 'list-group-item disabled';
    li.style.fontStyle = 'oblique';
    li.textContent = gettext("No memos yet.");
    memos_list.appendChild(li);
    return;
  }
  ids.forEach(function(id) {
    var memo = memos[id];
    var li = document.createElement('li');
    li.className = 'list-group-item memo-item' + (current_memo === memo.id ? ' tag-current' : '');
    var a = document.createElement('a');
    a.href = '#';
    a.className = 'memo-title';
    a.textContent = memo.title;
    a.addEventListener('click', function(e) { e.preventDefault(); openMemo(memo); });
    li.appendChild(a);
    var label = memoLinkLabel(memo);
    if(label) {
      var badge = document.createElement('span');
      badge.className = 'badge badge-secondary memo-link-badge';
      badge.textContent = label;
      li.appendChild(badge);
    }
    memos_list.appendChild(li);
  });
}

function loadMemos() {
  return getJSON('/api/project/' + project_id + '/memos')
  .then(function(result) {
    memos = {};
    result.memos.forEach(function(m) { memos[m.id] = m; });
    renderMemosList();
  })
  .catch(function(error) {
    console.error("Failed to load memos:", error);
    memos_list.innerHTML = '';
    var li = document.createElement('li');
    li.className = 'list-group-item disabled';
    li.textContent = gettext("Couldn't load memos!");
    memos_list.appendChild(li);
  });
}

function newMemo() {
  openMemo(null);
  showSideTab('memos');
}

function openMemo(memo) {
  current_memo = memo ? memo.id : null;
  current_document = null;
  current_tag = null;
  var links = document.getElementsByClassName('document-link-current');
  for(var i = links.length - 1; i >= 0; --i) {
    links[i].classList.remove('document-link-current');
  }
  highlights = {};
  export_button.style.display = 'none';
  document_contents.style.direction = 'ltr';
  document_contents.innerHTML = '';

  var form = document.createElement('form');
  form.className = 'memo-form';

  var title = document.createElement('input');
  title.type = 'text';
  title.className = 'form-control memo-title-input';
  title.maxLength = 200;
  title.required = true;
  title.placeholder = gettext("Memo title");
  title.value = memo ? memo.title : '';
  form.appendChild(title);

  var link = document.createElement('select');
  link.className = 'form-control memo-link-select';
  var none = document.createElement('option');
  none.value = '';
  none.textContent = gettext("Not linked");
  link.appendChild(none);
  var docs_group = document.createElement('optgroup');
  docs_group.label = gettext("Documents");
  Object.keys(documents).forEach(function(id) {
    var o = document.createElement('option');
    o.value = 'd' + id;
    o.textContent = documents[id].name;
    docs_group.appendChild(o);
  });
  link.appendChild(docs_group);
  var tags_group = document.createElement('optgroup');
  tags_group.label = gettext("Tags");
  Object.keys(tags).map(function(id) { return [id, tags[id].path]; })
    .sort(function(a, b) { return a[1] < b[1] ? -1 : 1; })
    .forEach(function(pair) {
      var o = document.createElement('option');
      o.value = 't' + pair[0];
      o.textContent = pair[1];
      tags_group.appendChild(o);
    });
  link.appendChild(tags_group);
  if(memo && memo.document_id !== null) { link.value = 'd' + memo.document_id; }
  else if(memo && memo.tag_id !== null) { link.value = 't' + memo.tag_id; }
  form.appendChild(link);

  var body = document.createElement('textarea');
  body.className = 'form-control memo-body';
  body.rows = 16;
  body.placeholder = gettext("Write your memo here...");
  body.value = memo ? memo.content : '';
  form.appendChild(body);

  var buttons = document.createElement('div');
  buttons.className = 'memo-buttons';
  var save = document.createElement('button');
  save.type = 'submit';
  save.className = 'btn btn-primary';
  save.textContent = gettext("Save memo");
  buttons.appendChild(save);
  if(memo) {
    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'btn btn-outline-danger';
    del.textContent = gettext("Delete memo");
    del.addEventListener('click', function() {
      askConfirm(gettext("Delete this memo?"), function() {
      deleteURL('/api/project/' + project_id + '/memo/' + memo.id)
      .then(function() {
        delete memos[memo.id];
        current_memo = null;
        document_contents.innerHTML = '<p style="font-style: oblique; text-align: center;"></p>';
        document_contents.firstChild.textContent = gettext("Memo deleted.");
        renderMemosList();
      })
      .catch(function(error) {
        alert(gettext("Couldn't delete memo!") + "\n\n" + error);
      });
      });
    });
    buttons.appendChild(del);
  }
  form.appendChild(buttons);

  form.addEventListener('submit', function(e) {
    e.preventDefault();
    var data = {title: title.value, content: body.value, document_id: null, tag_id: null};
    if(link.value.charAt(0) === 'd') { data.document_id = parseInt(link.value.substring(1)); }
    else if(link.value.charAt(0) === 't') { data.tag_id = parseInt(link.value.substring(1)); }
    var request = memo
      ? patchJSON('/api/project/' + project_id + '/memo/' + memo.id, data)
      : postJSON('/api/project/' + project_id + '/memos', data);
    request.then(function(saved) {

      var memo_id = saved ? saved.id : memo.id;
      return loadMemos().then(function() { return memo_id; });
    })
    .then(function(memo_id) {
      var saved = memos[memo_id];
      current_memo = saved.id;
      renderMemosList();
      openMemo(saved);
      var ok = document.createElement('div');
      ok.className = 'alert alert-success memo-saved';
      ok.textContent = gettext("Memo saved.");
      document_contents.insertBefore(ok, document_contents.firstChild);
      window.setTimeout(function() { if(ok.parentNode) { ok.parentNode.removeChild(ok); } }, 2500);
    })
    .catch(function(error) {
      alert(gettext("Couldn't save memo!") + "\n\n" + error);
    });
  });

  document_contents.appendChild(form);
  renderMemosList();
  title.focus();
}

loadMemos();

function statsBars(rows, labelKey, valueKey, color) {
  var max = rows.reduce(function(m, r) { return Math.max(m, r[valueKey]); }, 0) || 1;
  var wrap = document.createElement('div');
  wrap.className = 'stats-bars';
  rows.forEach(function(r) {
    var row = document.createElement('div');
    row.className = 'stats-bar-row';
    var label = document.createElement('span');
    label.className = 'stats-bar-label';
    label.textContent = r[labelKey];
    label.title = r[labelKey];
    var track = document.createElement('span');
    track.className = 'stats-bar-track';
    var fill = document.createElement('span');
    fill.className = 'stats-bar-fill';
    fill.style.width = Math.max(2, 100 * r[valueKey] / max) + '%';
    if(color) { fill.style.background = color; }
    track.appendChild(fill);
    var val = document.createElement('span');
    val.className = 'stats-bar-value';
    val.textContent = r[valueKey];
    row.appendChild(label);
    row.appendChild(track);
    row.appendChild(val);
    wrap.appendChild(row);
  });
  return wrap;
}

function statsSection(title) {
  var sec = document.createElement('section');
  sec.className = 'stats-section';
  var h = document.createElement('h5');
  h.textContent = title;
  sec.appendChild(h);
  return sec;
}

function csvEscape(v) {
  v = '' + v;
  return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

function downloadStatsCsv(stats) {
  var path = {};
  stats.tag_stats.forEach(function(t) { path[t.id] = t.path; });
  var lines = ['# ' + gettext("Tag frequency"), ['tag', 'highlights', 'documents'].join(',')];
  stats.tag_stats.forEach(function(t) {
    lines.push([csvEscape(t.path), t.count, t.documents].join(','));
  });
  lines.push('', '# ' + gettext("Co-occurrence"), ['tag_a', 'tag_b', 'highlights'].join(','));
  stats.cooccurrence.forEach(function(c) {
    lines.push([csvEscape(path[c.a]), csvEscape(path[c.b]), c.count].join(','));
  });
  var blob = new Blob(['﻿' + lines.join('\n')], {type: 'text/csv;charset=utf-8'});
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'joaqda-statistics.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(function() { URL.revokeObjectURL(a.href); }, 1000);
}

function showStats() {
  showSpinner();
  getJSON('/api/project/' + project_id + '/stats')
  .then(function(stats) {
    current_document = null;
    current_tag = null;
    current_memo = null;
    highlights = {};
    var links = document.getElementsByClassName('document-link-current');
    for(var i = links.length - 1; i >= 0; --i) {
      links[i].classList.remove('document-link-current');
    }
    export_button.style.display = 'none';
    document_contents.style.direction = 'ltr';
    document_contents.innerHTML = '';
    var root = document.createElement('div');
    root.className = 'stats';

    var head = document.createElement('div');
    head.className = 'stats-head';
    var h = document.createElement('h4');
    h.textContent = gettext("Project statistics");
    head.appendChild(h);
    var exp = document.createElement('button');
    exp.type = 'button';
    exp.className = 'btn btn-sm btn-outline-primary';
    exp.textContent = gettext("Download CSV");
    exp.addEventListener('click', function() { downloadStatsCsv(stats); });
    head.appendChild(exp);
    root.appendChild(head);

    var kpis = document.createElement('div');
    kpis.className = 'stats-kpis';
    [
      [stats.documents, gettext("Documents")],
      [stats.highlights, gettext("Highlights")],
      [stats.coded_highlights, gettext("Tagged highlights")],
      [stats.tags, gettext("Tags")],
    ].forEach(function(k) {
      var card = document.createElement('div');
      card.className = 'stats-kpi';
      var n = document.createElement('div');
      n.className = 'stats-kpi-n';
      n.textContent = k[0];
      var l = document.createElement('div');
      l.className = 'stats-kpi-l';
      l.textContent = k[1];
      card.appendChild(n);
      card.appendChild(l);
      kpis.appendChild(card);
    });
    root.appendChild(kpis);

    if(stats.highlights === 0) {
      var empty = document.createElement('p');
      empty.className = 'stats-empty';
      empty.textContent = gettext("Nothing to analyse yet: highlight some text and tag it.");
      root.appendChild(empty);
      document_contents.appendChild(root);
      return;
    }

    var used = stats.tag_stats.filter(function(t) { return t.count > 0; }).slice(0, 25);
    var sec = statsSection(gettext("Tag frequency"));
    if(used.length) { sec.appendChild(statsBars(used, 'path', 'count')); }
    else { sec.appendChild(document.createTextNode(gettext("No tagged highlights yet."))); }
    root.appendChild(sec);

    sec = statsSection(gettext("Highlights per document"));
    sec.appendChild(statsBars(stats.doc_stats.slice(0, 25), 'name', 'highlights', 'linear-gradient(90deg, #0F6F61, #7CAFA4)'));
    root.appendChild(sec);

    var top = used.slice(0, 10);
    if(top.length >= 2) {
      sec = statsSection(gettext("Co-occurrence of tags"));
      var note = document.createElement('p');
      note.className = 'stats-note';
      note.textContent = gettext("Number of highlights carrying both tags.");
      sec.appendChild(note);
      var pair = {};
      var max = 1;
      stats.cooccurrence.forEach(function(c) {
        pair[c.a + '-' + c.b] = c.count;
        pair[c.b + '-' + c.a] = c.count;
        max = Math.max(max, c.count);
      });
      var table = document.createElement('table');
      table.className = 'stats-heat';
      var thead = document.createElement('tr');
      thead.appendChild(document.createElement('th'));
      top.forEach(function(t) {
        var th = document.createElement('th');
        th.textContent = t.path;
        th.title = t.path;
        thead.appendChild(th);
      });
      table.appendChild(thead);
      top.forEach(function(r) {
        var tr = document.createElement('tr');
        var th = document.createElement('th');
        th.textContent = r.path;
        th.title = r.path;
        tr.appendChild(th);
        top.forEach(function(c) {
          var td = document.createElement('td');
          if(r.id === c.id) {
            td.className = 'diag';
            td.textContent = r.count;
          } else {
            var n = pair[r.id + '-' + c.id] || 0;
            td.textContent = n || '';
            if(n) { td.style.background = 'rgba(15, 111, 97,' + (0.15 + 0.75 * n / max) + ')'; td.style.color = n / max > .5 ? '#fff' : 'inherit'; }
          }
          tr.appendChild(td);
        });
        table.appendChild(tr);
      });
      var scroller = document.createElement('div');
      scroller.className = 'stats-heat-wrap';
      scroller.appendChild(table);
      sec.appendChild(scroller);
      root.appendChild(sec);
    }

    if(stats.words.length) {
      sec = statsSection(gettext("Most frequent words in tagged text"));
      var cloud = document.createElement('div');
      cloud.className = 'stats-cloud';
      var wmax = stats.words[0][1], wmin = stats.words[stats.words.length - 1][1];
      var colors = ['#0F6F61', '#B26214', '#097689', '#955545', '#1C4C43'];
      stats.words.forEach(function(w, i) {
        var span = document.createElement('span');
        var f = wmax === wmin ? 0.5 : (w[1] - wmin) / (wmax - wmin);
        span.textContent = w[0];
        span.title = w[1];
        span.style.fontSize = (0.95 + 1.9 * f) + 'rem';
        span.style.fontWeight = f > 0.5 ? 700 : 500;
        span.style.color = colors[i % colors.length];
        cloud.appendChild(span);
      });
      sec.appendChild(cloud);
      root.appendChild(sec);
    }
    document_contents.appendChild(root);
    window.setTimeout(function() { window.scrollTo(0, 0); }, 0);
  })
  .catch(function(error) {
    console.error("Failed to load statistics:", error);
    alert(gettext("Error loading statistics!") + "\n\n" + error);
  })
  .then(hideSpinner);
}

longPollForEvents();
