// ---------------------------------------------------------------------------
//   S2 DHTML editor
//
//   s2edit.js - main editor declarations
// ---------------------------------------------------------------------------

var s2vars = {};
var s2nav = [];
var codeMirror;

// to the end of a line, numbered from 0
function moveCursor(line) {
    if (codeMirror) codeMirror.moveToLine(line);
}

$(document).ready( function() {
  s2initDrag();
  s2buildReference();

  var textarea = document.querySelector("#main");

  // Without the editor, the page works with the plain textarea.
  if (window.DWCodeMirror) {
    codeMirror = DWCodeMirror.s2(textarea, {
      // looked up when used, so that the page still works without s2-hint.js
      hint: function(editor) { return s2Hint(editor); },
      keys: {
        "Mod-s": function() { $("#compilelink").click(); },
        // After a space, indent; otherwise show the autocomplete.
        "Tab": function(editor) {
          var token = editor.getTokenAt(editor.getCursor());
          if (token.string.match(/\s+/)) editor.indent();
          else editor.complete();
        }
      }
    });
  }

  function scan() {
    textarea.value.split("\n").forEach(lineparser);
    buildnav();
  }

function lineparser(text, lineNo) {
    // Make a list of variables defined in doc so autocomplete can suggest them 
    var var_re = /var\s+(?:readonly\s+)?([\w_]+)[\[\](){}]*\s+([\w_]+)/g;
    var m;
    while ((m = var_re.exec(text)) !== null) {
        s2vars[m[2]] = m[1];
    }

    // Make a list of all propgroups for the nav sidebar
    var propgroup = /propgroup\s+([\w_]+)/i.exec(text);
    if (propgroup) {
        s2nav.push({name: propgroup[1], type: "navpropgroup", line: lineNo});
    }

    // Make a list of all module calls for the nav sidebar
    var module = /([A-Za-z0-9_]+::[A-Za-z0-9_]+)/i.exec(text);
    if (module) {
        s2nav.push({name: module[1], type: "navmethod", line: lineNo});
    }

    // Make a list of all non-module functions for the navbar
    var func = /function\s+([A-Za-z0-9_]+)/i.exec(text);
    if (func) {
        s2nav.push({name: func[1], type: "navfunction", line: lineNo});
    }
}

function buildnav() {
    var i = 0;
    var html = '';
    s2nav.sort(function(a, b){
        if (a.line < b.line) {
            return -1;
        } else if (a.line > b.line) {
            return 1;
        } else {
            return 0;
        }
    });
    
       for (var j = 0; j < s2nav.length; j++) {
            var sym = s2nav[j];
            html += '<div class="';
            html += sym.type;
            html += '"><a href="javascript:moveCursor(' + sym.line;
            html += ',0)">' + sym.name + "</a></div>\n";
        }
   $("#nav").html(html);
   s2nav =[];
}

// Intial build of the variable cache and nav sidebar
scan();

// Event listeners
$("#compilelink").click(function () {
  if (codeMirror) codeMirror.save();
	$.post(window.location.href, $( "#s2build" ).serialize(), function(data){
		$("#out").html(data);});
    });

window.setInterval(scan, 20000);
});

