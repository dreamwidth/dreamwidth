var DWEditor = (() => {
  var __defProp = Object.defineProperty;
  var __defProps = Object.defineProperties;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key2, value) => key2 in obj ? __defProp(obj, key2, { enumerable: true, configurable: true, writable: true, value }) : obj[key2] = value;
  var __spreadValues = (a, b) => {
    for (var prop in b || (b = {}))
      if (__hasOwnProp.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    if (__getOwnPropSymbols)
      for (var prop of __getOwnPropSymbols(b)) {
        if (__propIsEnum.call(b, prop))
          __defNormalProp(a, prop, b[prop]);
      }
    return a;
  };
  var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from2, except, desc) => {
    if (from2 && typeof from2 === "object" || typeof from2 === "function") {
      for (let key2 of __getOwnPropNames(from2))
        if (!__hasOwnProp.call(to, key2) && key2 !== except)
          __defProp(to, key2, { get: () => from2[key2], enumerable: !(desc = __getOwnPropDesc(from2, key2)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/index.js
  var index_exports = {};
  __export(index_exports, {
    appendQuote: () => appendQuote,
    flush: () => flush,
    focus: () => focus,
    getHTML: () => getHTML,
    imageSizeFields: () => imageSizeFields,
    insertHTMLBlock: () => insertHTMLBlock,
    insertImage: () => insertImage,
    isActive: () => isActive,
    isDirty: () => isDirty,
    mount: () => mount,
    reset: () => reset,
    setProfile: () => setProfile,
    unmount: () => unmount
  });

  // node_modules/orderedmap/dist/index.js
  function OrderedMap(content) {
    this.content = content;
  }
  OrderedMap.prototype = {
    constructor: OrderedMap,
    find: function(key2) {
      for (var i2 = 0; i2 < this.content.length; i2 += 2)
        if (this.content[i2] === key2) return i2;
      return -1;
    },
    // :: (string) → ?any
    // Retrieve the value stored under `key`, or return undefined when
    // no such key exists.
    get: function(key2) {
      var found2 = this.find(key2);
      return found2 == -1 ? void 0 : this.content[found2 + 1];
    },
    // :: (string, any, ?string) → OrderedMap
    // Create a new map by replacing the value of `key` with a new
    // value, or adding a binding to the end of the map. If `newKey` is
    // given, the key of the binding will be replaced with that key.
    update: function(key2, value, newKey) {
      var self = newKey && newKey != key2 ? this.remove(newKey) : this;
      var found2 = self.find(key2), content = self.content.slice();
      if (found2 == -1) {
        content.push(newKey || key2, value);
      } else {
        content[found2 + 1] = value;
        if (newKey) content[found2] = newKey;
      }
      return new OrderedMap(content);
    },
    // :: (string) → OrderedMap
    // Return a map with the given key removed, if it existed.
    remove: function(key2) {
      var found2 = this.find(key2);
      if (found2 == -1) return this;
      var content = this.content.slice();
      content.splice(found2, 2);
      return new OrderedMap(content);
    },
    // :: (string, any) → OrderedMap
    // Add a new key to the start of the map.
    addToStart: function(key2, value) {
      return new OrderedMap([key2, value].concat(this.remove(key2).content));
    },
    // :: (string, any) → OrderedMap
    // Add a new key to the end of the map.
    addToEnd: function(key2, value) {
      var content = this.remove(key2).content.slice();
      content.push(key2, value);
      return new OrderedMap(content);
    },
    // :: (string, string, any) → OrderedMap
    // Add a key after the given key. If `place` is not found, the new
    // key is added to the end.
    addBefore: function(place, key2, value) {
      var without = this.remove(key2), content = without.content.slice();
      var found2 = without.find(place);
      content.splice(found2 == -1 ? content.length : found2, 0, key2, value);
      return new OrderedMap(content);
    },
    // :: ((key: string, value: any))
    // Call the given function for each key/value pair in the map, in
    // order.
    forEach: function(f) {
      for (var i2 = 0; i2 < this.content.length; i2 += 2)
        f(this.content[i2], this.content[i2 + 1]);
    },
    // :: (union<Object, OrderedMap>) → OrderedMap
    // Create a new map by prepending the keys in this map that don't
    // appear in `map` before the keys in `map`.
    prepend: function(map2) {
      map2 = OrderedMap.from(map2);
      if (!map2.size) return this;
      return new OrderedMap(map2.content.concat(this.subtract(map2).content));
    },
    // :: (union<Object, OrderedMap>) → OrderedMap
    // Create a new map by appending the keys in this map that don't
    // appear in `map` after the keys in `map`.
    append: function(map2) {
      map2 = OrderedMap.from(map2);
      if (!map2.size) return this;
      return new OrderedMap(this.subtract(map2).content.concat(map2.content));
    },
    // :: (union<Object, OrderedMap>) → OrderedMap
    // Create a map containing all the keys in this map that don't
    // appear in `map`.
    subtract: function(map2) {
      var result = this;
      map2 = OrderedMap.from(map2);
      for (var i2 = 0; i2 < map2.content.length; i2 += 2)
        result = result.remove(map2.content[i2]);
      return result;
    },
    // :: () → Object
    // Turn ordered map into a plain object.
    toObject: function() {
      var result = {};
      this.forEach(function(key2, value) {
        result[key2] = value;
      });
      return result;
    },
    // :: number
    // The amount of keys in this map.
    get size() {
      return this.content.length >> 1;
    }
  };
  OrderedMap.from = function(value) {
    if (value instanceof OrderedMap) return value;
    var content = [];
    if (value) for (var prop in value) content.push(prop, value[prop]);
    return new OrderedMap(content);
  };
  var dist_default = OrderedMap;

  // node_modules/prosemirror-model/dist/index.js
  function findDiffStart(a, b, pos) {
    for (let i2 = 0; ; i2++) {
      if (i2 == a.childCount || i2 == b.childCount)
        return a.childCount == b.childCount ? null : pos;
      let childA = a.child(i2), childB = b.child(i2);
      if (childA == childB) {
        pos += childA.nodeSize;
        continue;
      }
      if (!childA.sameMarkup(childB))
        return pos;
      if (childA.isText && childA.text != childB.text) {
        let tA = childA.text, tB = childB.text, j = 0;
        for (; tA[j] == tB[j]; j++)
          pos++;
        if (j && j < tA.length && j < tB.length && surrogateHigh(tA.charCodeAt(j - 1)) && surrogateLow(tA.charCodeAt(j)))
          pos--;
        return pos;
      }
      if (childA.content.size || childB.content.size) {
        let inner = findDiffStart(childA.content, childB.content, pos + 1);
        if (inner != null)
          return inner;
      }
      pos += childA.nodeSize;
    }
  }
  function findDiffEnd(a, b, posA, posB) {
    for (let iA = a.childCount, iB = b.childCount; ; ) {
      if (iA == 0 || iB == 0)
        return iA == iB ? null : { a: posA, b: posB };
      let childA = a.child(--iA), childB = b.child(--iB), size = childA.nodeSize;
      if (childA == childB) {
        posA -= size;
        posB -= size;
        continue;
      }
      if (!childA.sameMarkup(childB))
        return { a: posA, b: posB };
      if (childA.isText && childA.text != childB.text) {
        let tA = childA.text, tB = childB.text, iA2 = tA.length, iB2 = tB.length;
        while (iA2 > 0 && iB2 > 0 && tA[iA2 - 1] == tB[iB2 - 1]) {
          iA2--;
          iB2--;
          posA--;
          posB--;
        }
        if (iA2 && iB2 && iA2 < tA.length && surrogateHigh(tA.charCodeAt(iA2 - 1)) && surrogateLow(tA.charCodeAt(iA2))) {
          posA++;
          posB++;
        }
        return { a: posA, b: posB };
      }
      if (childA.content.size || childB.content.size) {
        let inner = findDiffEnd(childA.content, childB.content, posA - 1, posB - 1);
        if (inner)
          return inner;
      }
      posA -= size;
      posB -= size;
    }
  }
  function surrogateLow(ch) {
    return ch >= 56320 && ch < 57344;
  }
  function surrogateHigh(ch) {
    return ch >= 55296 && ch < 56320;
  }
  var Fragment = class _Fragment {
    /**
    @internal
    */
    constructor(content, size) {
      this.content = content;
      this.size = size || 0;
      if (size == null)
        for (let i2 = 0; i2 < content.length; i2++)
          this.size += content[i2].nodeSize;
    }
    /**
    Invoke a callback for all descendant nodes between the given two
    positions (relative to start of this fragment). Doesn't descend
    into a node when the callback returns `false`.
    */
    nodesBetween(from2, to, f, nodeStart = 0, parent) {
      for (let i2 = 0, pos = 0; pos < to; i2++) {
        let child = this.content[i2], end = pos + child.nodeSize;
        if (end > from2 && f(child, nodeStart + pos, parent || null, i2) !== false && child.content.size) {
          let start = pos + 1;
          child.nodesBetween(Math.max(0, from2 - start), Math.min(child.content.size, to - start), f, nodeStart + start);
        }
        pos = end;
      }
    }
    /**
    Call the given callback for every descendant node. `pos` will be
    relative to the start of the fragment. The callback may return
    `false` to prevent traversal of a given node's children.
    */
    descendants(f) {
      this.nodesBetween(0, this.size, f);
    }
    /**
    Extract the text between `from` and `to`. See the same method on
    [`Node`](https://prosemirror.net/docs/ref/#model.Node.textBetween).
    */
    textBetween(from2, to, blockSeparator, leafText) {
      let text = "", first = true;
      this.nodesBetween(from2, to, (node, pos) => {
        let nodeText = node.isText ? node.text.slice(Math.max(from2, pos) - pos, to - pos) : !node.isLeaf ? "" : leafText ? typeof leafText === "function" ? leafText(node) : leafText : node.type.spec.leafText ? node.type.spec.leafText(node) : "";
        if (node.isBlock && (node.isLeaf && nodeText || node.isTextblock) && blockSeparator) {
          if (first)
            first = false;
          else
            text += blockSeparator;
        }
        text += nodeText;
      }, 0);
      return text;
    }
    /**
    Create a new fragment containing the combined content of this
    fragment and the other.
    */
    append(other) {
      if (!other.size)
        return this;
      if (!this.size)
        return other;
      let last = this.lastChild, first = other.firstChild, content = this.content.slice(), i2 = 0;
      if (last.isText && last.sameMarkup(first)) {
        content[content.length - 1] = last.withText(last.text + first.text);
        i2 = 1;
      }
      for (; i2 < other.content.length; i2++)
        content.push(other.content[i2]);
      return new _Fragment(content, this.size + other.size);
    }
    /**
    Cut out the sub-fragment between the two given positions.
    */
    cut(from2, to = this.size) {
      if (from2 == 0 && to == this.size)
        return this;
      let result = [], size = 0;
      if (to > from2)
        for (let i2 = 0, pos = 0; pos < to; i2++) {
          let child = this.content[i2], end = pos + child.nodeSize;
          if (end > from2) {
            if (pos < from2 || end > to) {
              if (child.isText)
                child = child.cut(Math.max(0, from2 - pos), Math.min(child.text.length, to - pos));
              else
                child = child.cut(Math.max(0, from2 - pos - 1), Math.min(child.content.size, to - pos - 1));
            }
            result.push(child);
            size += child.nodeSize;
          }
          pos = end;
        }
      return new _Fragment(result, size);
    }
    /**
    @internal
    */
    cutByIndex(from2, to) {
      if (from2 == to)
        return _Fragment.empty;
      if (from2 == 0 && to == this.content.length)
        return this;
      return new _Fragment(this.content.slice(from2, to));
    }
    /**
    Create a new fragment in which the node at the given index is
    replaced by the given node.
    */
    replaceChild(index, node) {
      let current = this.content[index];
      if (current == node)
        return this;
      let copy2 = this.content.slice();
      let size = this.size + node.nodeSize - current.nodeSize;
      copy2[index] = node;
      return new _Fragment(copy2, size);
    }
    /**
    Create a new fragment by prepending the given node to this
    fragment.
    */
    addToStart(node) {
      return new _Fragment([node].concat(this.content), this.size + node.nodeSize);
    }
    /**
    Create a new fragment by appending the given node to this
    fragment.
    */
    addToEnd(node) {
      return new _Fragment(this.content.concat(node), this.size + node.nodeSize);
    }
    /**
    Compare this fragment to another one.
    */
    eq(other) {
      if (this.content.length != other.content.length)
        return false;
      for (let i2 = 0; i2 < this.content.length; i2++)
        if (!this.content[i2].eq(other.content[i2]))
          return false;
      return true;
    }
    /**
    The first child of the fragment, or `null` if it is empty.
    */
    get firstChild() {
      return this.content.length ? this.content[0] : null;
    }
    /**
    The last child of the fragment, or `null` if it is empty.
    */
    get lastChild() {
      return this.content.length ? this.content[this.content.length - 1] : null;
    }
    /**
    The number of child nodes in this fragment.
    */
    get childCount() {
      return this.content.length;
    }
    /**
    Get the child node at the given index. Raise an error when the
    index is out of range.
    */
    child(index) {
      let found2 = this.content[index];
      if (!found2)
        throw new RangeError("Index " + index + " out of range for " + this);
      return found2;
    }
    /**
    Get the child node at the given index, if it exists.
    */
    maybeChild(index) {
      return this.content[index] || null;
    }
    /**
    Call `f` for every child node, passing the node, its offset
    into this parent node, and its index.
    */
    forEach(f) {
      for (let i2 = 0, p = 0; i2 < this.content.length; i2++) {
        let child = this.content[i2];
        f(child, p, i2);
        p += child.nodeSize;
      }
    }
    /**
    Find the first position at which this fragment and another
    fragment differ, or `null` if they are the same.
    */
    findDiffStart(other, pos = 0) {
      return findDiffStart(this, other, pos);
    }
    /**
    Find the first position, searching from the end, at which this
    fragment and the given fragment differ, or `null` if they are
    the same. Since this position will not be the same in both
    nodes, an object with two separate positions is returned.
    */
    findDiffEnd(other, pos = this.size, otherPos = other.size) {
      return findDiffEnd(this, other, pos, otherPos);
    }
    /**
    Find the index and inner offset corresponding to a given relative
    position in this fragment. The result object will be reused
    (overwritten) the next time the function is called. @internal
    */
    findIndex(pos) {
      if (pos == 0)
        return retIndex(0, pos);
      if (pos == this.size)
        return retIndex(this.content.length, pos);
      if (pos > this.size || pos < 0)
        throw new RangeError(`Position ${pos} outside of fragment (${this})`);
      for (let i2 = 0, curPos = 0; ; i2++) {
        let cur = this.child(i2), end = curPos + cur.nodeSize;
        if (end >= pos) {
          if (end == pos)
            return retIndex(i2 + 1, end);
          return retIndex(i2, curPos);
        }
        curPos = end;
      }
    }
    /**
    Return a debugging string that describes this fragment.
    */
    toString() {
      return "<" + this.toStringInner() + ">";
    }
    /**
    @internal
    */
    toStringInner() {
      return this.content.join(", ");
    }
    /**
    Create a JSON-serializeable representation of this fragment.
    */
    toJSON() {
      return this.content.length ? this.content.map((n) => n.toJSON()) : null;
    }
    /**
    Deserialize a fragment from its JSON representation.
    */
    static fromJSON(schema2, value) {
      if (!value)
        return _Fragment.empty;
      if (!Array.isArray(value))
        throw new RangeError("Invalid input for Fragment.fromJSON");
      return _Fragment.fromArray(value.map(schema2.nodeFromJSON));
    }
    /**
    Build a fragment from an array of nodes. Ensures that adjacent
    text nodes with the same marks are joined together.
    */
    static fromArray(array) {
      if (!array.length)
        return _Fragment.empty;
      let joined, size = 0;
      for (let i2 = 0; i2 < array.length; i2++) {
        let node = array[i2];
        size += node.nodeSize;
        if (i2 && node.isText && array[i2 - 1].sameMarkup(node)) {
          if (!joined)
            joined = array.slice(0, i2);
          joined[joined.length - 1] = node.withText(joined[joined.length - 1].text + node.text);
        } else if (joined) {
          joined.push(node);
        }
      }
      return new _Fragment(joined || array, size);
    }
    /**
    Create a fragment from something that can be interpreted as a
    set of nodes. For `null`, it returns the empty fragment. For a
    fragment, the fragment itself. For a node or array of nodes, a
    fragment containing those nodes.
    */
    static from(nodes2) {
      if (!nodes2)
        return _Fragment.empty;
      if (nodes2 instanceof _Fragment)
        return nodes2;
      if (Array.isArray(nodes2))
        return this.fromArray(nodes2);
      if (nodes2.attrs)
        return new _Fragment([nodes2], nodes2.nodeSize);
      throw new RangeError("Can not convert " + nodes2 + " to a Fragment" + (nodes2.nodesBetween ? " (looks like multiple versions of prosemirror-model were loaded)" : ""));
    }
  };
  Fragment.empty = new Fragment([], 0);
  var found = { index: 0, offset: 0 };
  function retIndex(index, offset) {
    found.index = index;
    found.offset = offset;
    return found;
  }
  function compareDeep(a, b) {
    if (a === b)
      return true;
    if (!(a && typeof a == "object") || !(b && typeof b == "object"))
      return false;
    let array = Array.isArray(a);
    if (Array.isArray(b) != array)
      return false;
    if (array) {
      if (a.length != b.length)
        return false;
      for (let i2 = 0; i2 < a.length; i2++)
        if (!compareDeep(a[i2], b[i2]))
          return false;
    } else {
      for (let p in a)
        if (!(p in b) || !compareDeep(a[p], b[p]))
          return false;
      for (let p in b)
        if (!(p in a))
          return false;
    }
    return true;
  }
  var Mark = class _Mark {
    /**
    @internal
    */
    constructor(type, attrs) {
      this.type = type;
      this.attrs = attrs;
    }
    /**
    Given a set of marks, create a new set which contains this one as
    well, in the right position. If this mark is already in the set,
    the set itself is returned. If any marks that are set to be
    [exclusive](https://prosemirror.net/docs/ref/#model.MarkSpec.excludes) with this mark are present,
    those are replaced by this one.
    */
    addToSet(set) {
      let copy2, placed = false;
      for (let i2 = 0; i2 < set.length; i2++) {
        let other = set[i2];
        if (this.eq(other))
          return set;
        if (this.type.excludes(other.type)) {
          if (!copy2)
            copy2 = set.slice(0, i2);
        } else if (other.type.excludes(this.type)) {
          return set;
        } else {
          if (!placed && other.type.rank > this.type.rank) {
            if (!copy2)
              copy2 = set.slice(0, i2);
            copy2.push(this);
            placed = true;
          }
          if (copy2)
            copy2.push(other);
        }
      }
      if (!copy2)
        copy2 = set.slice();
      if (!placed)
        copy2.push(this);
      return copy2;
    }
    /**
    Remove this mark from the given set, returning a new set. If this
    mark is not in the set, the set itself is returned.
    */
    removeFromSet(set) {
      for (let i2 = 0; i2 < set.length; i2++)
        if (this.eq(set[i2]))
          return set.slice(0, i2).concat(set.slice(i2 + 1));
      return set;
    }
    /**
    Test whether this mark is in the given set of marks.
    */
    isInSet(set) {
      for (let i2 = 0; i2 < set.length; i2++)
        if (this.eq(set[i2]))
          return true;
      return false;
    }
    /**
    Test whether this mark has the same type and attributes as
    another mark.
    */
    eq(other) {
      return this == other || this.type == other.type && compareDeep(this.attrs, other.attrs);
    }
    /**
    Convert this mark to a JSON-serializeable representation.
    */
    toJSON() {
      let obj = { type: this.type.name };
      for (let _ in this.attrs) {
        obj.attrs = this.attrs;
        break;
      }
      return obj;
    }
    /**
    Deserialize a mark from JSON.
    */
    static fromJSON(schema2, json) {
      if (!json)
        throw new RangeError("Invalid input for Mark.fromJSON");
      let type = schema2.marks[json.type];
      if (!type)
        throw new RangeError(`There is no mark type ${json.type} in this schema`);
      let mark = type.create(json.attrs);
      type.checkAttrs(mark.attrs);
      return mark;
    }
    /**
    Test whether two sets of marks are identical.
    */
    static sameSet(a, b) {
      if (a == b)
        return true;
      if (a.length != b.length)
        return false;
      for (let i2 = 0; i2 < a.length; i2++)
        if (!a[i2].eq(b[i2]))
          return false;
      return true;
    }
    /**
    Create a properly sorted mark set from null, a single mark, or an
    unsorted array of marks.
    */
    static setFrom(marks2) {
      if (!marks2 || Array.isArray(marks2) && marks2.length == 0)
        return _Mark.none;
      if (marks2 instanceof _Mark)
        return [marks2];
      let copy2 = marks2.slice();
      copy2.sort((a, b) => a.type.rank - b.type.rank);
      return copy2;
    }
  };
  Mark.none = [];
  var ReplaceError = class extends Error {
  };
  var Slice = class _Slice {
    /**
    Create a slice. When specifying a non-zero open depth, you must
    make sure that there are nodes of at least that depth at the
    appropriate side of the fragment—i.e. if the fragment is an
    empty paragraph node, `openStart` and `openEnd` can't be greater
    than 1.
    
    It is not necessary for the content of open nodes to conform to
    the schema's content constraints, though it should be a valid
    start/end/middle for such a node, depending on which sides are
    open.
    */
    constructor(content, openStart, openEnd) {
      this.content = content;
      this.openStart = openStart;
      this.openEnd = openEnd;
    }
    /**
    The size this slice would add when inserted into a document.
    */
    get size() {
      return this.content.size - this.openStart - this.openEnd;
    }
    /**
    @internal
    */
    insertAt(pos, fragment) {
      let content = insertInto(this.content, pos + this.openStart, fragment, this.openStart + 1, this.openEnd + 1);
      return content && new _Slice(content, this.openStart, this.openEnd);
    }
    /**
    @internal
    */
    removeBetween(from2, to) {
      return new _Slice(removeRange(this.content, from2 + this.openStart, to + this.openStart), this.openStart, this.openEnd);
    }
    /**
    Tests whether this slice is equal to another slice.
    */
    eq(other) {
      return this.content.eq(other.content) && this.openStart == other.openStart && this.openEnd == other.openEnd;
    }
    /**
    @internal
    */
    toString() {
      return this.content + "(" + this.openStart + "," + this.openEnd + ")";
    }
    /**
    Convert a slice to a JSON-serializable representation.
    */
    toJSON() {
      if (!this.content.size)
        return null;
      let json = { content: this.content.toJSON() };
      if (this.openStart > 0)
        json.openStart = this.openStart;
      if (this.openEnd > 0)
        json.openEnd = this.openEnd;
      return json;
    }
    /**
    Deserialize a slice from its JSON representation.
    */
    static fromJSON(schema2, json) {
      if (!json)
        return _Slice.empty;
      let openStart = json.openStart || 0, openEnd = json.openEnd || 0;
      if (typeof openStart != "number" || typeof openEnd != "number")
        throw new RangeError("Invalid input for Slice.fromJSON");
      return new _Slice(Fragment.fromJSON(schema2, json.content), openStart, openEnd);
    }
    /**
    Create a slice from a fragment by taking the maximum possible
    open value on both side of the fragment.
    */
    static maxOpen(fragment, openIsolating = true) {
      let openStart = 0, openEnd = 0;
      for (let n = fragment.firstChild; n && !n.isLeaf && (openIsolating || !n.type.spec.isolating); n = n.firstChild)
        openStart++;
      for (let n = fragment.lastChild; n && !n.isLeaf && (openIsolating || !n.type.spec.isolating); n = n.lastChild)
        openEnd++;
      return new _Slice(fragment, openStart, openEnd);
    }
  };
  Slice.empty = new Slice(Fragment.empty, 0, 0);
  function removeRange(content, from2, to) {
    let { index, offset } = content.findIndex(from2), child = content.maybeChild(index);
    let { index: indexTo, offset: offsetTo } = content.findIndex(to);
    if (offset == from2 || child.isText) {
      if (offsetTo != to && !content.child(indexTo).isText)
        throw new RangeError("Removing non-flat range");
      return content.cut(0, from2).append(content.cut(to));
    }
    if (index != indexTo)
      throw new RangeError("Removing non-flat range");
    return content.replaceChild(index, child.copy(removeRange(child.content, from2 - offset - 1, to - offset - 1)));
  }
  function insertInto(content, dist, insert, openStart, openEnd, parent) {
    let { index, offset } = content.findIndex(dist), child = content.maybeChild(index);
    if (offset == dist || child.isText) {
      if (parent && openStart <= 0 && openEnd <= 0 && !parent.canReplace(index, index, insert))
        return null;
      return content.cut(0, dist).append(insert).append(content.cut(dist));
    }
    let inner = insertInto(child.content, dist - offset - 1, insert, index == 0 ? openStart - 1 : 0, index == content.childCount - 1 ? openEnd - 1 : 0, child);
    return inner && content.replaceChild(index, child.copy(inner));
  }
  function replace($from, $to, slice2) {
    if (slice2.openStart > $from.depth)
      throw new ReplaceError("Inserted content deeper than insertion position");
    if ($from.depth - slice2.openStart != $to.depth - slice2.openEnd)
      throw new ReplaceError("Inconsistent open depths");
    return replaceOuter($from, $to, slice2, 0);
  }
  function replaceOuter($from, $to, slice2, depth) {
    let index = $from.index(depth), node = $from.node(depth);
    if (index == $to.index(depth) && depth < $from.depth - slice2.openStart) {
      let inner = replaceOuter($from, $to, slice2, depth + 1);
      return node.copy(node.content.replaceChild(index, inner));
    } else if (!slice2.content.size) {
      return close(node, replaceTwoWay($from, $to, depth));
    } else if (!slice2.openStart && !slice2.openEnd && $from.depth == depth && $to.depth == depth) {
      let parent = $from.parent, content = parent.content;
      return close(parent, content.cut(0, $from.parentOffset).append(slice2.content).append(content.cut($to.parentOffset)));
    } else {
      let { start, end } = prepareSliceForReplace(slice2, $from);
      return close(node, replaceThreeWay($from, start, end, $to, depth));
    }
  }
  function checkJoin(main, sub) {
    if (!sub.type.compatibleContent(main.type))
      throw new ReplaceError("Cannot join " + sub.type.name + " onto " + main.type.name);
  }
  function joinable($before, $after, depth) {
    let node = $before.node(depth);
    checkJoin(node, $after.node(depth));
    return node;
  }
  function addNode(child, target) {
    let last = target.length - 1;
    if (last >= 0 && child.isText && child.sameMarkup(target[last]))
      target[last] = child.withText(target[last].text + child.text);
    else
      target.push(child);
  }
  function addRange($start, $end, depth, target) {
    let node = ($end || $start).node(depth);
    let startIndex = 0, endIndex = $end ? $end.index(depth) : node.childCount;
    if ($start) {
      startIndex = $start.index(depth);
      if ($start.depth > depth) {
        startIndex++;
      } else if ($start.textOffset) {
        addNode($start.nodeAfter, target);
        startIndex++;
      }
    }
    for (let i2 = startIndex; i2 < endIndex; i2++)
      addNode(node.child(i2), target);
    if ($end && $end.depth == depth && $end.textOffset)
      addNode($end.nodeBefore, target);
  }
  function close(node, content) {
    node.type.checkContent(content);
    return node.copy(content);
  }
  function replaceThreeWay($from, $start, $end, $to, depth) {
    let openStart = $from.depth > depth && joinable($from, $start, depth + 1);
    let openEnd = $to.depth > depth && joinable($end, $to, depth + 1);
    let content = [];
    addRange(null, $from, depth, content);
    if (openStart && openEnd && $start.index(depth) == $end.index(depth)) {
      checkJoin(openStart, openEnd);
      addNode(close(openStart, replaceThreeWay($from, $start, $end, $to, depth + 1)), content);
    } else {
      if (openStart)
        addNode(close(openStart, replaceTwoWay($from, $start, depth + 1)), content);
      addRange($start, $end, depth, content);
      if (openEnd)
        addNode(close(openEnd, replaceTwoWay($end, $to, depth + 1)), content);
    }
    addRange($to, null, depth, content);
    return new Fragment(content);
  }
  function replaceTwoWay($from, $to, depth) {
    let content = [];
    addRange(null, $from, depth, content);
    if ($from.depth > depth) {
      let type = joinable($from, $to, depth + 1);
      addNode(close(type, replaceTwoWay($from, $to, depth + 1)), content);
    }
    addRange($to, null, depth, content);
    return new Fragment(content);
  }
  function prepareSliceForReplace(slice2, $along) {
    let extra = $along.depth - slice2.openStart, parent = $along.node(extra);
    let node = parent.copy(slice2.content);
    for (let i2 = extra - 1; i2 >= 0; i2--)
      node = $along.node(i2).copy(Fragment.from(node));
    return {
      start: node.resolveNoCache(slice2.openStart + extra),
      end: node.resolveNoCache(node.content.size - slice2.openEnd - extra)
    };
  }
  var ResolvedPos = class _ResolvedPos {
    /**
    @internal
    */
    constructor(pos, path, parentOffset) {
      this.pos = pos;
      this.path = path;
      this.parentOffset = parentOffset;
      this.depth = path.length / 3 - 1;
    }
    /**
    @internal
    */
    resolveDepth(val) {
      if (val == null)
        return this.depth;
      if (val < 0)
        return this.depth + val;
      return val;
    }
    /**
    The parent node that the position points into. Note that even if
    a position points into a text node, that node is not considered
    the parent—text nodes are ‘flat’ in this model, and have no content.
    */
    get parent() {
      return this.node(this.depth);
    }
    /**
    The root node in which the position was resolved.
    */
    get doc() {
      return this.node(0);
    }
    /**
    The ancestor node at the given level. `p.node(p.depth)` is the
    same as `p.parent`.
    */
    node(depth) {
      return this.path[this.resolveDepth(depth) * 3];
    }
    /**
    The index into the ancestor at the given level. If this points
    at the 3rd node in the 2nd paragraph on the top level, for
    example, `p.index(0)` is 1 and `p.index(1)` is 2.
    */
    index(depth) {
      return this.path[this.resolveDepth(depth) * 3 + 1];
    }
    /**
    The index pointing after this position into the ancestor at the
    given level.
    */
    indexAfter(depth) {
      depth = this.resolveDepth(depth);
      return this.index(depth) + (depth == this.depth && !this.textOffset ? 0 : 1);
    }
    /**
    The (absolute) position at the start of the node at the given
    level.
    */
    start(depth) {
      depth = this.resolveDepth(depth);
      return depth == 0 ? 0 : this.path[depth * 3 - 1] + 1;
    }
    /**
    The (absolute) position at the end of the node at the given
    level.
    */
    end(depth) {
      depth = this.resolveDepth(depth);
      return this.start(depth) + this.node(depth).content.size;
    }
    /**
    The (absolute) position directly before the wrapping node at the
    given level, or, when `depth` is `this.depth + 1`, the original
    position.
    */
    before(depth) {
      depth = this.resolveDepth(depth);
      if (!depth)
        throw new RangeError("There is no position before the top-level node");
      return depth == this.depth + 1 ? this.pos : this.path[depth * 3 - 1];
    }
    /**
    The (absolute) position directly after the wrapping node at the
    given level, or the original position when `depth` is `this.depth + 1`.
    */
    after(depth) {
      depth = this.resolveDepth(depth);
      if (!depth)
        throw new RangeError("There is no position after the top-level node");
      return depth == this.depth + 1 ? this.pos : this.path[depth * 3 - 1] + this.path[depth * 3].nodeSize;
    }
    /**
    When this position points into a text node, this returns the
    distance between the position and the start of the text node.
    Will be zero for positions that point between nodes.
    */
    get textOffset() {
      return this.pos - this.path[this.path.length - 1];
    }
    /**
    Get the node directly after the position, if any. If the position
    points into a text node, only the part of that node after the
    position is returned.
    */
    get nodeAfter() {
      let parent = this.parent, index = this.index(this.depth);
      if (index == parent.childCount)
        return null;
      let dOff = this.pos - this.path[this.path.length - 1], child = parent.child(index);
      return dOff ? parent.child(index).cut(dOff) : child;
    }
    /**
    Get the node directly before the position, if any. If the
    position points into a text node, only the part of that node
    before the position is returned.
    */
    get nodeBefore() {
      let index = this.index(this.depth);
      let dOff = this.pos - this.path[this.path.length - 1];
      if (dOff)
        return this.parent.child(index).cut(0, dOff);
      return index == 0 ? null : this.parent.child(index - 1);
    }
    /**
    Get the position at the given index in the parent node at the
    given depth (which defaults to `this.depth`).
    */
    posAtIndex(index, depth) {
      depth = this.resolveDepth(depth);
      let node = this.path[depth * 3], pos = depth == 0 ? 0 : this.path[depth * 3 - 1] + 1;
      for (let i2 = 0; i2 < index; i2++)
        pos += node.child(i2).nodeSize;
      return pos;
    }
    /**
    Get the marks at this position, factoring in the surrounding
    marks' [`inclusive`](https://prosemirror.net/docs/ref/#model.MarkSpec.inclusive) property. If the
    position is at the start of a non-empty node, the marks of the
    node after it (if any) are returned.
    */
    marks() {
      let parent = this.parent, index = this.index();
      if (parent.content.size == 0)
        return Mark.none;
      if (this.textOffset)
        return parent.child(index).marks;
      let main = parent.maybeChild(index - 1), other = parent.maybeChild(index);
      if (!main) {
        let tmp = main;
        main = other;
        other = tmp;
      }
      let marks2 = main.marks;
      for (var i2 = 0; i2 < marks2.length; i2++)
        if (marks2[i2].type.spec.inclusive === false && (!other || !marks2[i2].isInSet(other.marks)))
          marks2 = marks2[i2--].removeFromSet(marks2);
      return marks2;
    }
    /**
    Get the marks after the current position, if any, except those
    that are non-inclusive and not present at position `$end`. This
    is mostly useful for getting the set of marks to preserve after a
    deletion. Will return `null` if this position is at the end of
    its parent node or its parent node isn't a textblock (in which
    case no marks should be preserved).
    */
    marksAcross($end) {
      let after = this.parent.maybeChild(this.index());
      if (!after || !after.isInline)
        return null;
      let marks2 = after.marks, next = $end.parent.maybeChild($end.index());
      for (var i2 = 0; i2 < marks2.length; i2++)
        if (marks2[i2].type.spec.inclusive === false && (!next || !marks2[i2].isInSet(next.marks)))
          marks2 = marks2[i2--].removeFromSet(marks2);
      return marks2;
    }
    /**
    The depth up to which this position and the given (non-resolved)
    position share the same parent nodes.
    */
    sharedDepth(pos) {
      for (let depth = this.depth; depth > 0; depth--)
        if (this.start(depth) <= pos && this.end(depth) >= pos)
          return depth;
      return 0;
    }
    /**
    Returns a range based on the place where this position and the
    given position diverge around block content. If both point into
    the same textblock, for example, a range around that textblock
    will be returned. If they point into different blocks, the range
    around those blocks in their shared ancestor is returned. You can
    pass in an optional predicate that will be called with a parent
    node to see if a range into that parent is acceptable.
    */
    blockRange(other = this, pred) {
      if (other.pos < this.pos)
        return other.blockRange(this);
      for (let d = this.depth - (this.parent.inlineContent || this.pos == other.pos ? 1 : 0); d >= 0; d--)
        if (other.pos <= this.end(d) && (!pred || pred(this.node(d))))
          return new NodeRange(this, other, d);
      return null;
    }
    /**
    Query whether the given position shares the same parent node.
    */
    sameParent(other) {
      return this.pos - this.parentOffset == other.pos - other.parentOffset;
    }
    /**
    Return the greater of this and the given position.
    */
    max(other) {
      return other.pos > this.pos ? other : this;
    }
    /**
    Return the smaller of this and the given position.
    */
    min(other) {
      return other.pos < this.pos ? other : this;
    }
    /**
    @internal
    */
    toString() {
      let str = "";
      for (let i2 = 1; i2 <= this.depth; i2++)
        str += (str ? "/" : "") + this.node(i2).type.name + "_" + this.index(i2 - 1);
      return str + ":" + this.parentOffset;
    }
    /**
    @internal
    */
    static resolve(doc3, pos) {
      if (!(pos >= 0 && pos <= doc3.content.size))
        throw new RangeError("Position " + pos + " out of range");
      let path = [];
      let start = 0, parentOffset = pos;
      for (let node = doc3; ; ) {
        let { index, offset } = node.content.findIndex(parentOffset);
        let rem = parentOffset - offset;
        path.push(node, index, start + offset);
        if (!rem)
          break;
        node = node.child(index);
        if (node.isText)
          break;
        parentOffset = rem - 1;
        start += offset + 1;
      }
      return new _ResolvedPos(pos, path, parentOffset);
    }
    /**
    @internal
    */
    static resolveCached(doc3, pos) {
      let cache = resolveCache.get(doc3);
      if (cache) {
        for (let i2 = 0; i2 < cache.elts.length; i2++) {
          let elt = cache.elts[i2];
          if (elt.pos == pos)
            return elt;
        }
      } else {
        resolveCache.set(doc3, cache = new ResolveCache());
      }
      let result = cache.elts[cache.i] = _ResolvedPos.resolve(doc3, pos);
      cache.i = (cache.i + 1) % resolveCacheSize;
      return result;
    }
  };
  var ResolveCache = class {
    constructor() {
      this.elts = [];
      this.i = 0;
    }
  };
  var resolveCacheSize = 12;
  var resolveCache = /* @__PURE__ */ new WeakMap();
  var NodeRange = class {
    /**
    Construct a node range. `$from` and `$to` should point into the
    same node until at least the given `depth`, since a node range
    denotes an adjacent set of nodes in a single parent node.
    */
    constructor($from, $to, depth) {
      this.$from = $from;
      this.$to = $to;
      this.depth = depth;
    }
    /**
    The position at the start of the range.
    */
    get start() {
      return this.$from.before(this.depth + 1);
    }
    /**
    The position at the end of the range.
    */
    get end() {
      return this.$to.after(this.depth + 1);
    }
    /**
    The parent node that the range points into.
    */
    get parent() {
      return this.$from.node(this.depth);
    }
    /**
    The start index of the range in the parent node.
    */
    get startIndex() {
      return this.$from.index(this.depth);
    }
    /**
    The end index of the range in the parent node.
    */
    get endIndex() {
      return this.$to.indexAfter(this.depth);
    }
  };
  var emptyAttrs = /* @__PURE__ */ Object.create(null);
  var Node = class _Node {
    /**
    @internal
    */
    constructor(type, attrs, content, marks2 = Mark.none) {
      this.type = type;
      this.attrs = attrs;
      this.marks = marks2;
      this.content = content || Fragment.empty;
    }
    /**
    The array of this node's child nodes.
    */
    get children() {
      return this.content.content;
    }
    /**
    The size of this node, as defined by the integer-based [indexing
    scheme](https://prosemirror.net/docs/guide/#doc.indexing). For text nodes, this is the
    amount of characters. For other leaf nodes, it is one. For
    non-leaf nodes, it is the size of the content plus two (the
    start and end token).
    */
    get nodeSize() {
      return this.isLeaf ? 1 : 2 + this.content.size;
    }
    /**
    The number of children that the node has.
    */
    get childCount() {
      return this.content.childCount;
    }
    /**
    Get the child node at the given index. Raises an error when the
    index is out of range.
    */
    child(index) {
      return this.content.child(index);
    }
    /**
    Get the child node at the given index, if it exists.
    */
    maybeChild(index) {
      return this.content.maybeChild(index);
    }
    /**
    Call `f` for every child node, passing the node, its offset
    into this parent node, and its index.
    */
    forEach(f) {
      this.content.forEach(f);
    }
    /**
    Invoke a callback for all descendant nodes recursively overlapping
    the given two positions that are relative to start of this
    node's content. This includes all ancestors of the nodes
    containing the two positions. The callback is invoked with the
    node, its position relative to the original node (method receiver),
    its parent node, and its child index. When the callback returns
    false for a given node, that node's children will not be
    recursed over. The last parameter can be used to specify a
    starting position to count from.
    */
    nodesBetween(from2, to, f, startPos = 0) {
      this.content.nodesBetween(from2, to, f, startPos, this);
    }
    /**
    Call the given callback for every descendant node. Doesn't
    descend into a node when the callback returns `false`.
    */
    descendants(f) {
      this.nodesBetween(0, this.content.size, f);
    }
    /**
    Concatenates all the text nodes found in this fragment and its
    children.
    */
    get textContent() {
      return this.isLeaf && this.type.spec.leafText ? this.type.spec.leafText(this) : this.textBetween(0, this.content.size, "");
    }
    /**
    Get all text between positions `from` and `to`. When
    `blockSeparator` is given, it will be inserted to separate text
    from different block nodes. If `leafText` is given, it'll be
    inserted for every non-text leaf node encountered, otherwise
    [`leafText`](https://prosemirror.net/docs/ref/#model.NodeSpec.leafText) will be used.
    */
    textBetween(from2, to, blockSeparator, leafText) {
      return this.content.textBetween(from2, to, blockSeparator, leafText);
    }
    /**
    Returns this node's first child, or `null` if there are no
    children.
    */
    get firstChild() {
      return this.content.firstChild;
    }
    /**
    Returns this node's last child, or `null` if there are no
    children.
    */
    get lastChild() {
      return this.content.lastChild;
    }
    /**
    Test whether two nodes represent the same piece of document.
    */
    eq(other) {
      return this == other || this.sameMarkup(other) && this.content.eq(other.content);
    }
    /**
    Compare the markup (type, attributes, and marks) of this node to
    those of another. Returns `true` if both have the same markup.
    */
    sameMarkup(other) {
      return this.hasMarkup(other.type, other.attrs, other.marks);
    }
    /**
    Check whether this node's markup correspond to the given type,
    attributes, and marks.
    */
    hasMarkup(type, attrs, marks2) {
      return this.type == type && compareDeep(this.attrs, attrs || type.defaultAttrs || emptyAttrs) && Mark.sameSet(this.marks, marks2 || Mark.none);
    }
    /**
    Create a new node with the same markup as this node, containing
    the given content (or empty, if no content is given).
    */
    copy(content = null) {
      if (content == this.content)
        return this;
      return new _Node(this.type, this.attrs, content, this.marks);
    }
    /**
    Create a copy of this node, with the given set of marks instead
    of the node's own marks.
    */
    mark(marks2) {
      return marks2 == this.marks ? this : new _Node(this.type, this.attrs, this.content, marks2);
    }
    /**
    Create a copy of this node with only the content between the
    given positions. If `to` is not given, it defaults to the end of
    the node.
    */
    cut(from2, to = this.content.size) {
      if (from2 == 0 && to == this.content.size)
        return this;
      return this.copy(this.content.cut(from2, to));
    }
    /**
    Cut out the part of the document between the given positions, and
    return it as a `Slice` object.
    */
    slice(from2, to = this.content.size, includeParents = false) {
      if (from2 == to)
        return Slice.empty;
      let $from = this.resolve(from2), $to = this.resolve(to);
      let depth = includeParents ? 0 : $from.sharedDepth(to);
      let start = $from.start(depth), node = $from.node(depth);
      let content = node.content.cut($from.pos - start, $to.pos - start);
      return new Slice(content, $from.depth - depth, $to.depth - depth);
    }
    /**
    Replace the part of the document between the given positions with
    the given slice. The slice must 'fit', meaning its open sides
    must be able to connect to the surrounding content, and its
    content nodes must be valid children for the node they are placed
    into. If any of this is violated, an error of type
    [`ReplaceError`](https://prosemirror.net/docs/ref/#model.ReplaceError) is thrown.
    */
    replace(from2, to, slice2) {
      return replace(this.resolve(from2), this.resolve(to), slice2);
    }
    /**
    Find the node directly after the given position.
    */
    nodeAt(pos) {
      for (let node = this; ; ) {
        let { index, offset } = node.content.findIndex(pos);
        node = node.maybeChild(index);
        if (!node)
          return null;
        if (offset == pos || node.isText)
          return node;
        pos -= offset + 1;
      }
    }
    /**
    Find the (direct) child node after the given offset, if any,
    and return it along with its index and offset relative to this
    node.
    */
    childAfter(pos) {
      let { index, offset } = this.content.findIndex(pos);
      return { node: this.content.maybeChild(index), index, offset };
    }
    /**
    Find the (direct) child node before the given offset, if any,
    and return it along with its index and offset relative to this
    node.
    */
    childBefore(pos) {
      if (pos == 0)
        return { node: null, index: 0, offset: 0 };
      let { index, offset } = this.content.findIndex(pos);
      if (offset < pos)
        return { node: this.content.child(index), index, offset };
      let node = this.content.child(index - 1);
      return { node, index: index - 1, offset: offset - node.nodeSize };
    }
    /**
    Resolve the given position in the document, returning an
    [object](https://prosemirror.net/docs/ref/#model.ResolvedPos) with information about its context.
    */
    resolve(pos) {
      return ResolvedPos.resolveCached(this, pos);
    }
    /**
    @internal
    */
    resolveNoCache(pos) {
      return ResolvedPos.resolve(this, pos);
    }
    /**
    Test whether a given mark or mark type occurs in this document
    between the two given positions.
    */
    rangeHasMark(from2, to, type) {
      let found2 = false;
      if (to > from2)
        this.nodesBetween(from2, to, (node) => {
          if (type.isInSet(node.marks))
            found2 = true;
          return !found2;
        });
      return found2;
    }
    /**
    True when this is a block (non-inline node)
    */
    get isBlock() {
      return this.type.isBlock;
    }
    /**
    True when this is a textblock node, a block node with inline
    content.
    */
    get isTextblock() {
      return this.type.isTextblock;
    }
    /**
    True when this node allows inline content.
    */
    get inlineContent() {
      return this.type.inlineContent;
    }
    /**
    True when this is an inline node (a text node or a node that can
    appear among text).
    */
    get isInline() {
      return this.type.isInline;
    }
    /**
    True when this is a text node.
    */
    get isText() {
      return this.type.isText;
    }
    /**
    True when this is a leaf node.
    */
    get isLeaf() {
      return this.type.isLeaf;
    }
    /**
    True when this is an atom, i.e. when it does not have directly
    editable content. This is usually the same as `isLeaf`, but can
    be configured with the [`atom` property](https://prosemirror.net/docs/ref/#model.NodeSpec.atom)
    on a node's spec (typically used when the node is displayed as
    an uneditable [node view](https://prosemirror.net/docs/ref/#view.NodeView)).
    */
    get isAtom() {
      return this.type.isAtom;
    }
    /**
    Return a string representation of this node for debugging
    purposes.
    */
    toString() {
      if (this.type.spec.toDebugString)
        return this.type.spec.toDebugString(this);
      let name = this.type.name;
      if (this.content.size)
        name += "(" + this.content.toStringInner() + ")";
      return wrapMarks(this.marks, name);
    }
    /**
    Get the content match in this node at the given index.
    */
    contentMatchAt(index) {
      let match = this.type.contentMatch.matchFragment(this.content, 0, index);
      if (!match)
        throw new Error("Called contentMatchAt on a node with invalid content");
      return match;
    }
    /**
    Test whether replacing the range between `from` and `to` (by
    child index) with the given replacement fragment (which defaults
    to the empty fragment) would leave the node's content valid. You
    can optionally pass `start` and `end` indices into the
    replacement fragment.
    */
    canReplace(from2, to, replacement = Fragment.empty, start = 0, end = replacement.childCount) {
      let one = this.contentMatchAt(from2).matchFragment(replacement, start, end);
      let two = one && one.matchFragment(this.content, to);
      if (!two || !two.validEnd)
        return false;
      for (let i2 = start; i2 < end; i2++)
        if (!this.type.allowsMarks(replacement.child(i2).marks))
          return false;
      return true;
    }
    /**
    Test whether replacing the range `from` to `to` (by index) with
    a node of the given type would leave the node's content valid.
    */
    canReplaceWith(from2, to, type, marks2) {
      if (marks2 && !this.type.allowsMarks(marks2))
        return false;
      let start = this.contentMatchAt(from2).matchType(type);
      let end = start && start.matchFragment(this.content, to);
      return end ? end.validEnd : false;
    }
    /**
    Test whether the given node's content could be appended to this
    node. If that node is empty, this will only return true if there
    is at least one node type that can appear in both nodes (to avoid
    merging completely incompatible nodes).
    */
    canAppend(other) {
      if (other.content.size)
        return this.canReplace(this.childCount, this.childCount, other.content);
      else
        return this.type.compatibleContent(other.type);
    }
    /**
    Check whether this node and its descendants conform to the
    schema, and raise an exception when they do not.
    */
    check() {
      this.type.checkContent(this.content);
      this.type.checkAttrs(this.attrs);
      let copy2 = Mark.none;
      for (let i2 = 0; i2 < this.marks.length; i2++) {
        let mark = this.marks[i2];
        mark.type.checkAttrs(mark.attrs);
        copy2 = mark.addToSet(copy2);
      }
      if (!Mark.sameSet(copy2, this.marks))
        throw new RangeError(`Invalid collection of marks for node ${this.type.name}: ${this.marks.map((m) => m.type.name)}`);
      this.content.forEach((node) => node.check());
    }
    /**
    Return a JSON-serializeable representation of this node.
    */
    toJSON() {
      let obj = { type: this.type.name };
      for (let _ in this.attrs) {
        obj.attrs = this.attrs;
        break;
      }
      if (this.content.size)
        obj.content = this.content.toJSON();
      if (this.marks.length)
        obj.marks = this.marks.map((n) => n.toJSON());
      return obj;
    }
    /**
    Deserialize a node from its JSON representation.
    */
    static fromJSON(schema2, json) {
      if (!json)
        throw new RangeError("Invalid input for Node.fromJSON");
      let marks2 = void 0;
      if (json.marks) {
        if (!Array.isArray(json.marks))
          throw new RangeError("Invalid mark data for Node.fromJSON");
        marks2 = json.marks.map(schema2.markFromJSON);
      }
      if (json.type == "text") {
        if (typeof json.text != "string")
          throw new RangeError("Invalid text node in JSON");
        return schema2.text(json.text, marks2);
      }
      let content = Fragment.fromJSON(schema2, json.content);
      let node = schema2.nodeType(json.type).create(json.attrs, content, marks2);
      node.type.checkAttrs(node.attrs);
      return node;
    }
  };
  Node.prototype.text = void 0;
  var TextNode = class _TextNode extends Node {
    /**
    @internal
    */
    constructor(type, attrs, content, marks2) {
      super(type, attrs, null, marks2);
      if (!content)
        throw new RangeError("Empty text nodes are not allowed");
      this.text = content;
    }
    toString() {
      if (this.type.spec.toDebugString)
        return this.type.spec.toDebugString(this);
      return wrapMarks(this.marks, JSON.stringify(this.text));
    }
    get textContent() {
      return this.text;
    }
    textBetween(from2, to) {
      return this.text.slice(from2, to);
    }
    get nodeSize() {
      return this.text.length;
    }
    mark(marks2) {
      return marks2 == this.marks ? this : new _TextNode(this.type, this.attrs, this.text, marks2);
    }
    withText(text) {
      if (text == this.text)
        return this;
      return new _TextNode(this.type, this.attrs, text, this.marks);
    }
    cut(from2 = 0, to = this.text.length) {
      if (from2 == 0 && to == this.text.length)
        return this;
      return this.withText(this.text.slice(from2, to));
    }
    eq(other) {
      return this.sameMarkup(other) && this.text == other.text;
    }
    toJSON() {
      let base2 = super.toJSON();
      base2.text = this.text;
      return base2;
    }
  };
  function wrapMarks(marks2, str) {
    for (let i2 = marks2.length - 1; i2 >= 0; i2--)
      str = marks2[i2].type.name + "(" + str + ")";
    return str;
  }
  var ContentMatch = class _ContentMatch {
    /**
    @internal
    */
    constructor(validEnd) {
      this.validEnd = validEnd;
      this.next = [];
      this.wrapCache = [];
    }
    /**
    @internal
    */
    static parse(string, nodeTypes) {
      let stream = new TokenStream(string, nodeTypes);
      if (stream.next == null)
        return _ContentMatch.empty;
      let expr = parseExpr(stream);
      if (stream.next)
        stream.err("Unexpected trailing text");
      let match = dfa(nfa(expr));
      checkForDeadEnds(match, stream);
      return match;
    }
    /**
    Match a node type, returning a match after that node if
    successful.
    */
    matchType(type) {
      for (let i2 = 0; i2 < this.next.length; i2++)
        if (this.next[i2].type == type)
          return this.next[i2].next;
      return null;
    }
    /**
    Try to match a fragment. Returns the resulting match when
    successful.
    */
    matchFragment(frag, start = 0, end = frag.childCount) {
      let cur = this;
      for (let i2 = start; cur && i2 < end; i2++)
        cur = cur.matchType(frag.child(i2).type);
      return cur;
    }
    /**
    @internal
    */
    get inlineContent() {
      return this.next.length != 0 && this.next[0].type.isInline;
    }
    /**
    Get the first matching node type at this match position that can
    be generated.
    */
    get defaultType() {
      for (let i2 = 0; i2 < this.next.length; i2++) {
        let { type } = this.next[i2];
        if (!(type.isText || type.hasRequiredAttrs()))
          return type;
      }
      return null;
    }
    /**
    @internal
    */
    compatible(other) {
      for (let i2 = 0; i2 < this.next.length; i2++)
        for (let j = 0; j < other.next.length; j++)
          if (this.next[i2].type == other.next[j].type)
            return true;
      return false;
    }
    /**
    Try to match the given fragment, and if that fails, see if it can
    be made to match by inserting nodes in front of it. When
    successful, return a fragment of inserted nodes (which may be
    empty if nothing had to be inserted). When `toEnd` is true, only
    return a fragment if the resulting match goes to the end of the
    content expression.
    */
    fillBefore(after, toEnd = false, startIndex = 0) {
      let seen = [this];
      function search(match, types) {
        let finished = match.matchFragment(after, startIndex);
        if (finished && (!toEnd || finished.validEnd))
          return Fragment.from(types.map((tp) => tp.createAndFill()));
        for (let i2 = 0; i2 < match.next.length; i2++) {
          let { type, next } = match.next[i2];
          if (!(type.isText || type.hasRequiredAttrs()) && seen.indexOf(next) == -1) {
            seen.push(next);
            let found2 = search(next, types.concat(type));
            if (found2)
              return found2;
          }
        }
        return null;
      }
      return search(this, []);
    }
    /**
    Find a set of wrapping node types that would allow a node of the
    given type to appear at this position. The result may be empty
    (when it fits directly) and will be null when no such wrapping
    exists.
    */
    findWrapping(target) {
      for (let i2 = 0; i2 < this.wrapCache.length; i2 += 2)
        if (this.wrapCache[i2] == target)
          return this.wrapCache[i2 + 1];
      let computed = this.computeWrapping(target);
      this.wrapCache.push(target, computed);
      return computed;
    }
    /**
    @internal
    */
    computeWrapping(target) {
      let seen = /* @__PURE__ */ Object.create(null), active = [{ match: this, type: null, via: null }];
      while (active.length) {
        let current = active.shift(), match = current.match;
        if (match.matchType(target)) {
          let result = [];
          for (let obj = current; obj.type; obj = obj.via)
            result.push(obj.type);
          return result.reverse();
        }
        for (let i2 = 0; i2 < match.next.length; i2++) {
          let { type, next } = match.next[i2];
          if (!type.isLeaf && !type.hasRequiredAttrs() && !(type.name in seen) && (!current.type || next.validEnd)) {
            active.push({ match: type.contentMatch, type, via: current });
            seen[type.name] = true;
          }
        }
      }
      return null;
    }
    /**
    The number of outgoing edges this node has in the finite
    automaton that describes the content expression.
    */
    get edgeCount() {
      return this.next.length;
    }
    /**
    Get the _n_​th outgoing edge from this node in the finite
    automaton that describes the content expression.
    */
    edge(n) {
      if (n >= this.next.length)
        throw new RangeError(`There's no ${n}th edge in this content match`);
      return this.next[n];
    }
    /**
    @internal
    */
    toString() {
      let seen = [];
      function scan(m) {
        seen.push(m);
        for (let i2 = 0; i2 < m.next.length; i2++)
          if (seen.indexOf(m.next[i2].next) == -1)
            scan(m.next[i2].next);
      }
      scan(this);
      return seen.map((m, i2) => {
        let out = i2 + (m.validEnd ? "*" : " ") + " ";
        for (let i3 = 0; i3 < m.next.length; i3++)
          out += (i3 ? ", " : "") + m.next[i3].type.name + "->" + seen.indexOf(m.next[i3].next);
        return out;
      }).join("\n");
    }
  };
  ContentMatch.empty = new ContentMatch(true);
  var TokenStream = class {
    constructor(string, nodeTypes) {
      this.string = string;
      this.nodeTypes = nodeTypes;
      this.inline = null;
      this.pos = 0;
      this.tokens = string.split(/\s*(?=\b|\W|$)/);
      if (this.tokens[this.tokens.length - 1] == "")
        this.tokens.pop();
      if (this.tokens[0] == "")
        this.tokens.shift();
    }
    get next() {
      return this.tokens[this.pos];
    }
    eat(tok) {
      return this.next == tok && (this.pos++ || true);
    }
    err(str) {
      throw new SyntaxError(str + " (in content expression '" + this.string + "')");
    }
  };
  function parseExpr(stream) {
    let exprs = [];
    do {
      exprs.push(parseExprSeq(stream));
    } while (stream.eat("|"));
    return exprs.length == 1 ? exprs[0] : { type: "choice", exprs };
  }
  function parseExprSeq(stream) {
    let exprs = [];
    do {
      exprs.push(parseExprSubscript(stream));
    } while (stream.next && stream.next != ")" && stream.next != "|");
    return exprs.length == 1 ? exprs[0] : { type: "seq", exprs };
  }
  function parseExprSubscript(stream) {
    let expr = parseExprAtom(stream);
    for (; ; ) {
      if (stream.eat("+"))
        expr = { type: "plus", expr };
      else if (stream.eat("*"))
        expr = { type: "star", expr };
      else if (stream.eat("?"))
        expr = { type: "opt", expr };
      else if (stream.eat("{"))
        expr = parseExprRange(stream, expr);
      else
        break;
    }
    return expr;
  }
  function parseNum(stream) {
    if (/\D/.test(stream.next))
      stream.err("Expected number, got '" + stream.next + "'");
    let result = Number(stream.next);
    stream.pos++;
    return result;
  }
  function parseExprRange(stream, expr) {
    let min = parseNum(stream), max = min;
    if (stream.eat(",")) {
      if (stream.next != "}")
        max = parseNum(stream);
      else
        max = -1;
    }
    if (!stream.eat("}"))
      stream.err("Unclosed braced range");
    return { type: "range", min, max, expr };
  }
  function resolveName(stream, name) {
    let types = stream.nodeTypes, type = types[name];
    if (type)
      return [type];
    let result = [];
    for (let typeName in types) {
      let type2 = types[typeName];
      if (type2.isInGroup(name))
        result.push(type2);
    }
    if (result.length == 0)
      stream.err("No node type or group '" + name + "' found");
    return result;
  }
  function parseExprAtom(stream) {
    if (stream.eat("(")) {
      let expr = parseExpr(stream);
      if (!stream.eat(")"))
        stream.err("Missing closing paren");
      return expr;
    } else if (!/\W/.test(stream.next)) {
      let exprs = resolveName(stream, stream.next).map((type) => {
        if (stream.inline == null)
          stream.inline = type.isInline;
        else if (stream.inline != type.isInline)
          stream.err("Mixing inline and block content");
        return { type: "name", value: type };
      });
      stream.pos++;
      return exprs.length == 1 ? exprs[0] : { type: "choice", exprs };
    } else {
      stream.err("Unexpected token '" + stream.next + "'");
    }
  }
  function nfa(expr) {
    let nfa2 = [[]];
    connect(compile(expr, 0), node());
    return nfa2;
    function node() {
      return nfa2.push([]) - 1;
    }
    function edge(from2, to, term) {
      let edge2 = { term, to };
      nfa2[from2].push(edge2);
      return edge2;
    }
    function connect(edges, to) {
      edges.forEach((edge2) => edge2.to = to);
    }
    function compile(expr2, from2) {
      if (expr2.type == "choice") {
        return expr2.exprs.reduce((out, expr3) => out.concat(compile(expr3, from2)), []);
      } else if (expr2.type == "seq") {
        for (let i2 = 0; ; i2++) {
          let next = compile(expr2.exprs[i2], from2);
          if (i2 == expr2.exprs.length - 1)
            return next;
          connect(next, from2 = node());
        }
      } else if (expr2.type == "star") {
        let loop = node();
        edge(from2, loop);
        connect(compile(expr2.expr, loop), loop);
        return [edge(loop)];
      } else if (expr2.type == "plus") {
        let loop = node();
        connect(compile(expr2.expr, from2), loop);
        connect(compile(expr2.expr, loop), loop);
        return [edge(loop)];
      } else if (expr2.type == "opt") {
        return [edge(from2)].concat(compile(expr2.expr, from2));
      } else if (expr2.type == "range") {
        let cur = from2;
        for (let i2 = 0; i2 < expr2.min; i2++) {
          let next = node();
          connect(compile(expr2.expr, cur), next);
          cur = next;
        }
        if (expr2.max == -1) {
          connect(compile(expr2.expr, cur), cur);
        } else {
          for (let i2 = expr2.min; i2 < expr2.max; i2++) {
            let next = node();
            edge(cur, next);
            connect(compile(expr2.expr, cur), next);
            cur = next;
          }
        }
        return [edge(cur)];
      } else if (expr2.type == "name") {
        return [edge(from2, void 0, expr2.value)];
      } else {
        throw new Error("Unknown expr type");
      }
    }
  }
  function cmp(a, b) {
    return b - a;
  }
  function nullFrom(nfa2, node) {
    let result = [];
    scan(node);
    return result.sort(cmp);
    function scan(node2) {
      let edges = nfa2[node2];
      if (edges.length == 1 && !edges[0].term)
        return scan(edges[0].to);
      result.push(node2);
      for (let i2 = 0; i2 < edges.length; i2++) {
        let { term, to } = edges[i2];
        if (!term && result.indexOf(to) == -1)
          scan(to);
      }
    }
  }
  function dfa(nfa2) {
    let labeled = /* @__PURE__ */ Object.create(null);
    return explore(nullFrom(nfa2, 0));
    function explore(states) {
      let out = [];
      states.forEach((node) => {
        nfa2[node].forEach(({ term, to }) => {
          if (!term)
            return;
          let set;
          for (let i2 = 0; i2 < out.length; i2++)
            if (out[i2][0] == term)
              set = out[i2][1];
          nullFrom(nfa2, to).forEach((node2) => {
            if (!set)
              out.push([term, set = []]);
            if (set.indexOf(node2) == -1)
              set.push(node2);
          });
        });
      });
      let state = labeled[states.join(",")] = new ContentMatch(states.indexOf(nfa2.length - 1) > -1);
      for (let i2 = 0; i2 < out.length; i2++) {
        let states2 = out[i2][1].sort(cmp);
        state.next.push({ type: out[i2][0], next: labeled[states2.join(",")] || explore(states2) });
      }
      return state;
    }
  }
  function checkForDeadEnds(match, stream) {
    for (let i2 = 0, work = [match]; i2 < work.length; i2++) {
      let state = work[i2], dead = !state.validEnd, nodes2 = [];
      for (let j = 0; j < state.next.length; j++) {
        let { type, next } = state.next[j];
        nodes2.push(type.name);
        if (dead && !(type.isText || type.hasRequiredAttrs()))
          dead = false;
        if (work.indexOf(next) == -1)
          work.push(next);
      }
      if (dead)
        stream.err("Only non-generatable nodes (" + nodes2.join(", ") + ") in a required position (see https://prosemirror.net/docs/guide/#generatable)");
    }
  }
  function defaultAttrs(attrs) {
    let defaults = /* @__PURE__ */ Object.create(null);
    for (let attrName in attrs) {
      let attr = attrs[attrName];
      if (!attr.hasDefault)
        return null;
      defaults[attrName] = attr.default;
    }
    return defaults;
  }
  function computeAttrs(attrs, value) {
    let built = /* @__PURE__ */ Object.create(null);
    for (let name in attrs) {
      let given = value && value[name];
      if (given === void 0) {
        let attr = attrs[name];
        if (attr.hasDefault)
          given = attr.default;
        else
          throw new RangeError("No value supplied for attribute " + name);
      }
      built[name] = given;
    }
    return built;
  }
  function checkAttrs(attrs, values, type, name) {
    for (let attr in values)
      if (!(attr in attrs))
        throw new RangeError(`Unsupported attribute ${attr} for ${type} of type ${name}`);
    for (let attr in attrs) {
      if (attrs[attr].validate)
        attrs[attr].validate(values[attr]);
    }
  }
  function initAttrs(typeName, attrs) {
    let result = /* @__PURE__ */ Object.create(null);
    if (attrs)
      for (let name in attrs)
        result[name] = new Attribute(typeName, name, attrs[name]);
    return result;
  }
  var NodeType = class _NodeType {
    /**
    @internal
    */
    constructor(name, schema2, spec) {
      this.name = name;
      this.schema = schema2;
      this.spec = spec;
      this.markSet = null;
      this.groups = spec.group ? spec.group.split(" ") : [];
      this.attrs = initAttrs(name, spec.attrs);
      this.defaultAttrs = defaultAttrs(this.attrs);
      this.contentMatch = null;
      this.inlineContent = null;
      this.isBlock = !(spec.inline || name == "text");
      this.isText = name == "text";
    }
    /**
    True if this is an inline type.
    */
    get isInline() {
      return !this.isBlock;
    }
    /**
    True if this is a textblock type, a block that contains inline
    content.
    */
    get isTextblock() {
      return this.isBlock && this.inlineContent;
    }
    /**
    True for node types that allow no content.
    */
    get isLeaf() {
      return this.contentMatch == ContentMatch.empty;
    }
    /**
    True when this node is an atom, i.e. when it does not have
    directly editable content.
    */
    get isAtom() {
      return this.isLeaf || !!this.spec.atom;
    }
    /**
    Return true when this node type is part of the given
    [group](https://prosemirror.net/docs/ref/#model.NodeSpec.group).
    */
    isInGroup(group) {
      return this.groups.indexOf(group) > -1;
    }
    /**
    The node type's [whitespace](https://prosemirror.net/docs/ref/#model.NodeSpec.whitespace) option.
    */
    get whitespace() {
      return this.spec.whitespace || (this.spec.code ? "pre" : "normal");
    }
    /**
    Tells you whether this node type has any required attributes.
    */
    hasRequiredAttrs() {
      for (let n in this.attrs)
        if (this.attrs[n].isRequired)
          return true;
      return false;
    }
    /**
    Indicates whether this node allows some of the same content as
    the given node type.
    */
    compatibleContent(other) {
      return this == other || this.contentMatch.compatible(other.contentMatch);
    }
    /**
    @internal
    */
    computeAttrs(attrs) {
      if (!attrs && this.defaultAttrs)
        return this.defaultAttrs;
      else
        return computeAttrs(this.attrs, attrs);
    }
    /**
    Create a `Node` of this type. The given attributes are
    checked and defaulted (you can pass `null` to use the type's
    defaults entirely, if no required attributes exist). `content`
    may be a `Fragment`, a node, an array of nodes, or
    `null`. Similarly `marks` may be `null` to default to the empty
    set of marks.
    */
    create(attrs = null, content, marks2) {
      if (this.isText)
        throw new Error("NodeType.create can't construct text nodes");
      return new Node(this, this.computeAttrs(attrs), Fragment.from(content), Mark.setFrom(marks2));
    }
    /**
    Like [`create`](https://prosemirror.net/docs/ref/#model.NodeType.create), but check the given content
    against the node type's content restrictions, and throw an error
    if it doesn't match.
    */
    createChecked(attrs = null, content, marks2) {
      content = Fragment.from(content);
      this.checkContent(content);
      return new Node(this, this.computeAttrs(attrs), content, Mark.setFrom(marks2));
    }
    /**
    Like [`create`](https://prosemirror.net/docs/ref/#model.NodeType.create), but see if it is
    necessary to add nodes to the start or end of the given fragment
    to make it fit the node. If no fitting wrapping can be found,
    return null. Note that, due to the fact that required nodes can
    always be created, this will always succeed if you pass null or
    `Fragment.empty` as content.
    */
    createAndFill(attrs = null, content, marks2) {
      attrs = this.computeAttrs(attrs);
      content = Fragment.from(content);
      if (content.size) {
        let before = this.contentMatch.fillBefore(content);
        if (!before)
          return null;
        content = before.append(content);
      }
      let matched = this.contentMatch.matchFragment(content);
      let after = matched && matched.fillBefore(Fragment.empty, true);
      if (!after)
        return null;
      return new Node(this, attrs, content.append(after), Mark.setFrom(marks2));
    }
    /**
    Returns true if the given fragment is valid content for this node
    type.
    */
    validContent(content) {
      let result = this.contentMatch.matchFragment(content);
      if (!result || !result.validEnd)
        return false;
      for (let i2 = 0; i2 < content.childCount; i2++)
        if (!this.allowsMarks(content.child(i2).marks))
          return false;
      return true;
    }
    /**
    Throws a RangeError if the given fragment is not valid content for this
    node type.
    @internal
    */
    checkContent(content) {
      if (!this.validContent(content))
        throw new RangeError(`Invalid content for node ${this.name}: ${content.toString().slice(0, 50)}`);
    }
    /**
    @internal
    */
    checkAttrs(attrs) {
      checkAttrs(this.attrs, attrs, "node", this.name);
    }
    /**
    Check whether the given mark type is allowed in this node.
    */
    allowsMarkType(markType) {
      return this.markSet == null || this.markSet.indexOf(markType) > -1;
    }
    /**
    Test whether the given set of marks are allowed in this node.
    */
    allowsMarks(marks2) {
      if (this.markSet == null)
        return true;
      for (let i2 = 0; i2 < marks2.length; i2++)
        if (!this.allowsMarkType(marks2[i2].type))
          return false;
      return true;
    }
    /**
    Removes the marks that are not allowed in this node from the given set.
    */
    allowedMarks(marks2) {
      if (this.markSet == null)
        return marks2;
      let copy2;
      for (let i2 = 0; i2 < marks2.length; i2++) {
        if (!this.allowsMarkType(marks2[i2].type)) {
          if (!copy2)
            copy2 = marks2.slice(0, i2);
        } else if (copy2) {
          copy2.push(marks2[i2]);
        }
      }
      return !copy2 ? marks2 : copy2.length ? copy2 : Mark.none;
    }
    /**
    @internal
    */
    static compile(nodes2, schema2) {
      let result = /* @__PURE__ */ Object.create(null);
      nodes2.forEach((name, spec) => result[name] = new _NodeType(name, schema2, spec));
      let topType = schema2.spec.topNode || "doc";
      if (!result[topType])
        throw new RangeError("Schema is missing its top node type ('" + topType + "')");
      if (!result.text)
        throw new RangeError("Every schema needs a 'text' type");
      for (let _ in result.text.attrs)
        throw new RangeError("The text node type should not have attributes");
      return result;
    }
  };
  function validateType(typeName, attrName, type) {
    let types = type.split("|");
    return (value) => {
      let name = value === null ? "null" : typeof value;
      if (types.indexOf(name) < 0)
        throw new RangeError(`Expected value of type ${types} for attribute ${attrName} on type ${typeName}, got ${name}`);
    };
  }
  var Attribute = class {
    constructor(typeName, attrName, options) {
      this.hasDefault = Object.prototype.hasOwnProperty.call(options, "default");
      this.default = options.default;
      this.validate = typeof options.validate == "string" ? validateType(typeName, attrName, options.validate) : options.validate;
    }
    get isRequired() {
      return !this.hasDefault;
    }
  };
  var MarkType = class _MarkType {
    /**
    @internal
    */
    constructor(name, rank, schema2, spec) {
      this.name = name;
      this.rank = rank;
      this.schema = schema2;
      this.spec = spec;
      this.attrs = initAttrs(name, spec.attrs);
      this.excluded = null;
      let defaults = defaultAttrs(this.attrs);
      this.instance = defaults ? new Mark(this, defaults) : null;
    }
    /**
    Create a mark of this type. `attrs` may be `null` or an object
    containing only some of the mark's attributes. The others, if
    they have defaults, will be added.
    */
    create(attrs = null) {
      if (!attrs && this.instance)
        return this.instance;
      return new Mark(this, computeAttrs(this.attrs, attrs));
    }
    /**
    @internal
    */
    static compile(marks2, schema2) {
      let result = /* @__PURE__ */ Object.create(null), rank = 0;
      marks2.forEach((name, spec) => result[name] = new _MarkType(name, rank++, schema2, spec));
      return result;
    }
    /**
    When there is a mark of this type in the given set, a new set
    without it is returned. Otherwise, the input set is returned.
    */
    removeFromSet(set) {
      for (var i2 = 0; i2 < set.length; i2++)
        if (set[i2].type == this) {
          set = set.slice(0, i2).concat(set.slice(i2 + 1));
          i2--;
        }
      return set;
    }
    /**
    Tests whether there is a mark of this type in the given set.
    */
    isInSet(set) {
      for (let i2 = 0; i2 < set.length; i2++)
        if (set[i2].type == this)
          return set[i2];
    }
    /**
    @internal
    */
    checkAttrs(attrs) {
      checkAttrs(this.attrs, attrs, "mark", this.name);
    }
    /**
    Queries whether a given mark type is
    [excluded](https://prosemirror.net/docs/ref/#model.MarkSpec.excludes) by this one.
    */
    excludes(other) {
      return this.excluded.indexOf(other) > -1;
    }
  };
  var Schema = class {
    /**
    Construct a schema from a schema [specification](https://prosemirror.net/docs/ref/#model.SchemaSpec).
    */
    constructor(spec) {
      this.linebreakReplacement = null;
      this.cached = /* @__PURE__ */ Object.create(null);
      let instanceSpec = this.spec = {};
      for (let prop in spec)
        instanceSpec[prop] = spec[prop];
      instanceSpec.nodes = dist_default.from(spec.nodes), instanceSpec.marks = dist_default.from(spec.marks || {}), this.nodes = NodeType.compile(this.spec.nodes, this);
      this.marks = MarkType.compile(this.spec.marks, this);
      let contentExprCache = /* @__PURE__ */ Object.create(null);
      for (let prop in this.nodes) {
        if (prop in this.marks)
          throw new RangeError(prop + " can not be both a node and a mark");
        let type = this.nodes[prop], contentExpr = type.spec.content || "", markExpr = type.spec.marks;
        type.contentMatch = contentExprCache[contentExpr] || (contentExprCache[contentExpr] = ContentMatch.parse(contentExpr, this.nodes));
        type.inlineContent = type.contentMatch.inlineContent;
        if (type.spec.linebreakReplacement) {
          if (this.linebreakReplacement)
            throw new RangeError("Multiple linebreak nodes defined");
          if (!type.isInline || !type.isLeaf)
            throw new RangeError("Linebreak replacement nodes must be inline leaf nodes");
          this.linebreakReplacement = type;
        }
        type.markSet = markExpr == "_" ? null : markExpr ? gatherMarks(this, markExpr.split(" ")) : markExpr == "" || !type.inlineContent ? [] : null;
      }
      for (let prop in this.marks) {
        let type = this.marks[prop], excl = type.spec.excludes;
        type.excluded = excl == null ? [type] : excl == "" ? [] : gatherMarks(this, excl.split(" "));
      }
      this.nodeFromJSON = (json) => Node.fromJSON(this, json);
      this.markFromJSON = (json) => Mark.fromJSON(this, json);
      this.topNodeType = this.nodes[this.spec.topNode || "doc"];
      this.cached.wrappings = /* @__PURE__ */ Object.create(null);
    }
    /**
    Create a node in this schema. The `type` may be a string or a
    `NodeType` instance. Attributes will be extended with defaults,
    `content` may be a `Fragment`, `null`, a `Node`, or an array of
    nodes.
    */
    node(type, attrs = null, content, marks2) {
      if (typeof type == "string")
        type = this.nodeType(type);
      else if (!(type instanceof NodeType))
        throw new RangeError("Invalid node type: " + type);
      else if (type.schema != this)
        throw new RangeError("Node type from different schema used (" + type.name + ")");
      return type.createChecked(attrs, content, marks2);
    }
    /**
    Create a text node in the schema. Empty text nodes are not
    allowed.
    */
    text(text, marks2) {
      let type = this.nodes.text;
      return new TextNode(type, type.defaultAttrs, text, Mark.setFrom(marks2));
    }
    /**
    Create a mark with the given type and attributes.
    */
    mark(type, attrs) {
      if (typeof type == "string")
        type = this.marks[type];
      return type.create(attrs);
    }
    /**
    @internal
    */
    nodeType(name) {
      let found2 = this.nodes[name];
      if (!found2)
        throw new RangeError("Unknown node type: " + name);
      return found2;
    }
  };
  function gatherMarks(schema2, marks2) {
    let found2 = [];
    for (let i2 = 0; i2 < marks2.length; i2++) {
      let name = marks2[i2], mark = schema2.marks[name], ok = mark;
      if (mark) {
        found2.push(mark);
      } else {
        for (let prop in schema2.marks) {
          let mark2 = schema2.marks[prop];
          if (name == "_" || mark2.spec.group && mark2.spec.group.split(" ").indexOf(name) > -1)
            found2.push(ok = mark2);
        }
      }
      if (!ok)
        throw new SyntaxError("Unknown mark type: '" + marks2[i2] + "'");
    }
    return found2;
  }
  function isTagRule(rule) {
    return rule.tag != null;
  }
  function isStyleRule(rule) {
    return rule.style != null;
  }
  var DOMParser = class _DOMParser {
    /**
    Create a parser that targets the given schema, using the given
    parsing rules.
    */
    constructor(schema2, rules) {
      this.schema = schema2;
      this.rules = rules;
      this.tags = [];
      this.styles = [];
      let matchedStyles = this.matchedStyles = [];
      rules.forEach((rule) => {
        if (isTagRule(rule)) {
          this.tags.push(rule);
        } else if (isStyleRule(rule)) {
          let prop = /[^=]*/.exec(rule.style)[0];
          if (matchedStyles.indexOf(prop) < 0)
            matchedStyles.push(prop);
          this.styles.push(rule);
        }
      });
      this.normalizeLists = !this.tags.some((r) => {
        if (!/^(ul|ol)\b/.test(r.tag) || !r.node)
          return false;
        let node = schema2.nodes[r.node];
        return node.contentMatch.matchType(node);
      });
    }
    /**
    Parse a document from the content of a DOM node.
    */
    parse(dom, options = {}) {
      let context = new ParseContext(this, options, false);
      context.addAll(dom, Mark.none, options.from, options.to);
      return context.finish();
    }
    /**
    Parses the content of the given DOM node, like
    [`parse`](https://prosemirror.net/docs/ref/#model.DOMParser.parse), and takes the same set of
    options. But unlike that method, which produces a whole node,
    this one returns a slice that is open at the sides, meaning that
    the schema constraints aren't applied to the start of nodes to
    the left of the input and the end of nodes at the end.
    */
    parseSlice(dom, options = {}) {
      let context = new ParseContext(this, options, true);
      context.addAll(dom, Mark.none, options.from, options.to);
      return Slice.maxOpen(context.finish());
    }
    /**
    @internal
    */
    matchTag(dom, context, after) {
      for (let i2 = after ? this.tags.indexOf(after) + 1 : 0; i2 < this.tags.length; i2++) {
        let rule = this.tags[i2];
        if (matches(dom, rule.tag) && (rule.namespace === void 0 || dom.namespaceURI == rule.namespace) && (!rule.context || context.matchesContext(rule.context))) {
          if (rule.getAttrs) {
            let result = rule.getAttrs(dom);
            if (result === false)
              continue;
            rule.attrs = result || void 0;
          }
          return rule;
        }
      }
    }
    /**
    @internal
    */
    matchStyle(prop, value, context, after) {
      for (let i2 = after ? this.styles.indexOf(after) + 1 : 0; i2 < this.styles.length; i2++) {
        let rule = this.styles[i2], style = rule.style;
        if (style.indexOf(prop) != 0 || rule.context && !context.matchesContext(rule.context) || // Test that the style string either precisely matches the prop,
        // or has an '=' sign after the prop, followed by the given
        // value.
        style.length > prop.length && (style.charCodeAt(prop.length) != 61 || style.slice(prop.length + 1) != value))
          continue;
        if (rule.getAttrs) {
          let result = rule.getAttrs(value);
          if (result === false)
            continue;
          rule.attrs = result || void 0;
        }
        return rule;
      }
    }
    /**
    @internal
    */
    static schemaRules(schema2) {
      let result = [];
      function insert(rule) {
        let priority = rule.priority == null ? 50 : rule.priority, i2 = 0;
        for (; i2 < result.length; i2++) {
          let next = result[i2], nextPriority = next.priority == null ? 50 : next.priority;
          if (nextPriority < priority)
            break;
        }
        result.splice(i2, 0, rule);
      }
      for (let name in schema2.marks) {
        let rules = schema2.marks[name].spec.parseDOM;
        if (rules)
          rules.forEach((rule) => {
            insert(rule = copy(rule));
            if (!(rule.mark || rule.ignore || rule.clearMark))
              rule.mark = name;
          });
      }
      for (let name in schema2.nodes) {
        let rules = schema2.nodes[name].spec.parseDOM;
        if (rules)
          rules.forEach((rule) => {
            insert(rule = copy(rule));
            if (!(rule.node || rule.ignore || rule.mark))
              rule.node = name;
          });
      }
      return result;
    }
    /**
    Construct a DOM parser using the parsing rules listed in a
    schema's [node specs](https://prosemirror.net/docs/ref/#model.NodeSpec.parseDOM), reordered by
    [priority](https://prosemirror.net/docs/ref/#model.GenericParseRule.priority).
    */
    static fromSchema(schema2) {
      return schema2.cached.domParser || (schema2.cached.domParser = new _DOMParser(schema2, _DOMParser.schemaRules(schema2)));
    }
  };
  var blockTags = {
    address: true,
    article: true,
    aside: true,
    blockquote: true,
    canvas: true,
    dd: true,
    div: true,
    dl: true,
    fieldset: true,
    figcaption: true,
    figure: true,
    footer: true,
    form: true,
    h1: true,
    h2: true,
    h3: true,
    h4: true,
    h5: true,
    h6: true,
    header: true,
    hgroup: true,
    hr: true,
    li: true,
    noscript: true,
    ol: true,
    output: true,
    p: true,
    pre: true,
    section: true,
    table: true,
    tfoot: true,
    ul: true
  };
  var ignoreTags = {
    head: true,
    noscript: true,
    object: true,
    script: true,
    style: true,
    title: true
  };
  var listTags = { ol: true, ul: true };
  var OPT_PRESERVE_WS = 1;
  var OPT_PRESERVE_WS_FULL = 2;
  var OPT_OPEN_LEFT = 4;
  function wsOptionsFor(type, preserveWhitespace, base2) {
    if (preserveWhitespace != null)
      return (preserveWhitespace ? OPT_PRESERVE_WS : 0) | (preserveWhitespace === "full" ? OPT_PRESERVE_WS_FULL : 0);
    return type && type.whitespace == "pre" ? OPT_PRESERVE_WS | OPT_PRESERVE_WS_FULL : base2 & ~OPT_OPEN_LEFT;
  }
  var NodeContext = class {
    constructor(type, attrs, marks2, solid, match, options) {
      this.type = type;
      this.attrs = attrs;
      this.marks = marks2;
      this.solid = solid;
      this.options = options;
      this.content = [];
      this.activeMarks = Mark.none;
      this.match = match || (options & OPT_OPEN_LEFT ? null : type.contentMatch);
    }
    findWrapping(node) {
      if (!this.match) {
        if (!this.type)
          return [];
        let fill = this.type.contentMatch.fillBefore(Fragment.from(node));
        if (fill) {
          this.match = this.type.contentMatch.matchFragment(fill);
        } else {
          let start = this.type.contentMatch, wrap2;
          if (wrap2 = start.findWrapping(node.type)) {
            this.match = start;
            return wrap2;
          } else {
            return null;
          }
        }
      }
      return this.match.findWrapping(node.type);
    }
    finish(openEnd) {
      if (!(this.options & OPT_PRESERVE_WS)) {
        let last = this.content[this.content.length - 1], m;
        if (last && last.isText && (m = /[ \t\r\n\u000c]+$/.exec(last.text))) {
          let text = last;
          if (last.text.length == m[0].length)
            this.content.pop();
          else
            this.content[this.content.length - 1] = text.withText(text.text.slice(0, text.text.length - m[0].length));
        }
      }
      let content = Fragment.from(this.content);
      if (!openEnd && this.match)
        content = content.append(this.match.fillBefore(Fragment.empty, true));
      return this.type ? this.type.create(this.attrs, content, this.marks) : content;
    }
    inlineContext(node) {
      if (this.type)
        return this.type.inlineContent;
      if (this.content.length)
        return this.content[0].isInline;
      return node.parentNode && !blockTags.hasOwnProperty(node.parentNode.nodeName.toLowerCase());
    }
  };
  var ParseContext = class {
    constructor(parser, options, isOpen) {
      this.parser = parser;
      this.options = options;
      this.isOpen = isOpen;
      this.open = 0;
      this.localPreserveWS = false;
      let topNode = options.topNode, topContext;
      let topOptions = wsOptionsFor(null, options.preserveWhitespace, 0) | (isOpen ? OPT_OPEN_LEFT : 0);
      if (topNode)
        topContext = new NodeContext(topNode.type, topNode.attrs, Mark.none, true, options.topMatch || topNode.type.contentMatch, topOptions);
      else if (isOpen)
        topContext = new NodeContext(null, null, Mark.none, true, null, topOptions);
      else
        topContext = new NodeContext(parser.schema.topNodeType, null, Mark.none, true, null, topOptions);
      this.nodes = [topContext];
      this.find = options.findPositions;
      this.needsBlock = false;
    }
    get top() {
      return this.nodes[this.open];
    }
    // Add a DOM node to the content. Text is inserted as text node,
    // otherwise, the node is passed to `addElement` or, if it has a
    // `style` attribute, `addElementWithStyles`.
    addDOM(dom, marks2) {
      if (dom.nodeType == 3)
        this.addTextNode(dom, marks2);
      else if (dom.nodeType == 1)
        this.addElement(dom, marks2);
    }
    addTextNode(dom, marks2) {
      let value = dom.nodeValue;
      let top = this.top, preserveWS = top.options & OPT_PRESERVE_WS_FULL ? "full" : this.localPreserveWS || (top.options & OPT_PRESERVE_WS) > 0;
      let { schema: schema2 } = this.parser;
      if (preserveWS === "full" || top.inlineContext(dom) || /[^ \t\r\n\u000c]/.test(value)) {
        if (!preserveWS) {
          value = value.replace(/[ \t\r\n\u000c]+/g, " ");
          if (/^[ \t\r\n\u000c]/.test(value) && this.open == this.nodes.length - 1) {
            let nodeBefore = top.content[top.content.length - 1];
            let domNodeBefore = dom.previousSibling;
            if (!nodeBefore || domNodeBefore && domNodeBefore.nodeName == "BR" || nodeBefore.isText && /[ \t\r\n\u000c]$/.test(nodeBefore.text))
              value = value.slice(1);
          }
        } else if (preserveWS === "full") {
          value = value.replace(/\r\n?/g, "\n");
        } else if (schema2.linebreakReplacement && /[\r\n]/.test(value) && this.top.findWrapping(schema2.linebreakReplacement.create())) {
          let lines = value.split(/\r?\n|\r/);
          for (let i2 = 0; i2 < lines.length; i2++) {
            if (i2)
              this.insertNode(schema2.linebreakReplacement.create(), marks2, true);
            if (lines[i2])
              this.insertNode(schema2.text(lines[i2]), marks2, !/\S/.test(lines[i2]));
          }
          value = "";
        } else {
          value = value.replace(/\r?\n|\r/g, " ");
        }
        if (value)
          this.insertNode(schema2.text(value), marks2, !/\S/.test(value));
        this.findInText(dom);
      } else {
        this.findInside(dom);
      }
    }
    // Try to find a handler for the given tag and use that to parse. If
    // none is found, the element's content nodes are added directly.
    addElement(dom, marks2, matchAfter) {
      let outerWS = this.localPreserveWS, top = this.top;
      if (dom.tagName == "PRE" || /pre/.test(dom.style && dom.style.whiteSpace))
        this.localPreserveWS = true;
      let name = dom.nodeName.toLowerCase(), ruleID;
      if (listTags.hasOwnProperty(name) && this.parser.normalizeLists)
        normalizeList(dom);
      let rule = this.options.ruleFromNode && this.options.ruleFromNode(dom) || (ruleID = this.parser.matchTag(dom, this, matchAfter));
      out: if (rule ? rule.ignore : ignoreTags.hasOwnProperty(name)) {
        this.findInside(dom);
        this.ignoreFallback(dom, marks2);
      } else if (!rule || rule.skip || rule.closeParent) {
        if (rule && rule.closeParent)
          this.open = Math.max(0, this.open - 1);
        else if (rule && rule.skip.nodeType)
          dom = rule.skip;
        let sync, oldNeedsBlock = this.needsBlock;
        if (blockTags.hasOwnProperty(name)) {
          if (top.content.length && top.content[0].isInline && this.open) {
            this.open--;
            top = this.top;
          }
          sync = true;
          if (!top.type)
            this.needsBlock = true;
        } else if (!dom.firstChild) {
          this.leafFallback(dom, marks2);
          break out;
        }
        let innerMarks = rule && rule.skip ? marks2 : this.readStyles(dom, marks2);
        if (innerMarks)
          this.addAll(dom, innerMarks);
        if (sync)
          this.sync(top);
        this.needsBlock = oldNeedsBlock;
      } else {
        let innerMarks = this.readStyles(dom, marks2);
        if (innerMarks)
          this.addElementByRule(dom, rule, innerMarks, rule.consuming === false ? ruleID : void 0);
      }
      this.localPreserveWS = outerWS;
    }
    // Called for leaf DOM nodes that would otherwise be ignored
    leafFallback(dom, marks2) {
      if (dom.nodeName == "BR" && this.top.type && this.top.type.inlineContent)
        this.addTextNode(dom.ownerDocument.createTextNode("\n"), marks2);
    }
    // Called for ignored nodes
    ignoreFallback(dom, marks2) {
      if (dom.nodeName == "BR" && (!this.top.type || !this.top.type.inlineContent))
        this.findPlace(this.parser.schema.text("-"), marks2, true);
    }
    // Run any style parser associated with the node's styles. Either
    // return an updated array of marks, or null to indicate some of the
    // styles had a rule with `ignore` set.
    readStyles(dom, marks2) {
      let styles = dom.style;
      if (styles && styles.length)
        for (let i2 = 0; i2 < this.parser.matchedStyles.length; i2++) {
          let name = this.parser.matchedStyles[i2], value = styles.getPropertyValue(name);
          if (value)
            for (let after = void 0; ; ) {
              let rule = this.parser.matchStyle(name, value, this, after);
              if (!rule)
                break;
              if (rule.ignore)
                return null;
              if (rule.clearMark)
                marks2 = marks2.filter((m) => !rule.clearMark(m));
              else
                marks2 = marks2.concat(this.parser.schema.marks[rule.mark].create(rule.attrs));
              if (rule.consuming === false)
                after = rule;
              else
                break;
            }
        }
      return marks2;
    }
    // Look up a handler for the given node. If none are found, return
    // false. Otherwise, apply it, use its return value to drive the way
    // the node's content is wrapped, and return true.
    addElementByRule(dom, rule, marks2, continueAfter) {
      let sync, nodeType;
      if (rule.node) {
        nodeType = this.parser.schema.nodes[rule.node];
        if (!nodeType.isLeaf) {
          let inner = this.enter(nodeType, rule.attrs || null, marks2, rule.preserveWhitespace);
          if (inner) {
            sync = true;
            marks2 = inner;
          }
        } else if (!this.insertNode(nodeType.create(rule.attrs), marks2, dom.nodeName == "BR")) {
          this.leafFallback(dom, marks2);
        }
      } else {
        let markType = this.parser.schema.marks[rule.mark];
        marks2 = marks2.concat(markType.create(rule.attrs));
      }
      let startIn = this.top;
      if (nodeType && nodeType.isLeaf) {
        this.findInside(dom);
      } else if (continueAfter) {
        this.addElement(dom, marks2, continueAfter);
      } else if (rule.getContent) {
        this.findInside(dom);
        rule.getContent(dom, this.parser.schema).forEach((node) => this.insertNode(node, marks2, false));
      } else {
        let contentDOM = dom;
        if (typeof rule.contentElement == "string")
          contentDOM = dom.querySelector(rule.contentElement);
        else if (typeof rule.contentElement == "function")
          contentDOM = rule.contentElement(dom);
        else if (rule.contentElement)
          contentDOM = rule.contentElement;
        this.findAround(dom, contentDOM, true);
        this.addAll(contentDOM, marks2);
        this.findAround(dom, contentDOM, false);
      }
      if (sync && this.sync(startIn))
        this.open--;
    }
    // Add all child nodes between `startIndex` and `endIndex` (or the
    // whole node, if not given). If `sync` is passed, use it to
    // synchronize after every block element.
    addAll(parent, marks2, startIndex, endIndex) {
      let index = startIndex || 0;
      for (let dom = startIndex ? parent.childNodes[startIndex] : parent.firstChild, end = endIndex == null ? null : parent.childNodes[endIndex]; dom != end; dom = dom.nextSibling, ++index) {
        this.findAtPoint(parent, index);
        this.addDOM(dom, marks2);
      }
      this.findAtPoint(parent, index);
    }
    // Try to find a way to fit the given node type into the current
    // context. May add intermediate wrappers and/or leave non-solid
    // nodes that we're in.
    findPlace(node, marks2, cautious) {
      let route, sync;
      for (let depth = this.open, penalty = 0; depth >= 0; depth--) {
        let cx = this.nodes[depth];
        let found2 = cx.findWrapping(node);
        if (found2 && (!route || route.length > found2.length + penalty)) {
          route = found2;
          sync = cx;
          if (!found2.length)
            break;
        }
        if (cx.solid) {
          if (cautious)
            break;
          penalty += 2;
        }
      }
      if (!route)
        return null;
      this.sync(sync);
      for (let i2 = 0; i2 < route.length; i2++)
        marks2 = this.enterInner(route[i2], null, marks2, false);
      return marks2;
    }
    // Try to insert the given node, adjusting the context when needed.
    insertNode(node, marks2, cautious) {
      if (node.isInline && this.needsBlock && !this.top.type) {
        let block = this.textblockFromContext();
        if (block)
          marks2 = this.enterInner(block, null, marks2);
      }
      let innerMarks = this.findPlace(node, marks2, cautious);
      if (innerMarks) {
        this.closeExtra();
        let top = this.top;
        if (top.match)
          top.match = top.match.matchType(node.type);
        let nodeMarks = Mark.none;
        for (let m of innerMarks.concat(node.marks))
          if (top.type ? top.type.allowsMarkType(m.type) : markMayApply(m.type, node.type))
            nodeMarks = m.addToSet(nodeMarks);
        top.content.push(node.mark(nodeMarks));
        return true;
      }
      return false;
    }
    // Try to start a node of the given type, adjusting the context when
    // necessary.
    enter(type, attrs, marks2, preserveWS) {
      let innerMarks = this.findPlace(type.create(attrs), marks2, false);
      if (innerMarks)
        innerMarks = this.enterInner(type, attrs, marks2, true, preserveWS);
      return innerMarks;
    }
    // Open a node of the given type
    enterInner(type, attrs, marks2, solid = false, preserveWS) {
      this.closeExtra();
      let top = this.top;
      top.match = top.match && top.match.matchType(type);
      let options = wsOptionsFor(type, preserveWS, top.options);
      if (top.options & OPT_OPEN_LEFT && top.content.length == 0)
        options |= OPT_OPEN_LEFT;
      let applyMarks = Mark.none;
      marks2 = marks2.filter((m) => {
        if (top.type ? top.type.allowsMarkType(m.type) : markMayApply(m.type, type)) {
          applyMarks = m.addToSet(applyMarks);
          return false;
        }
        return true;
      });
      this.nodes.push(new NodeContext(type, attrs, applyMarks, solid, null, options));
      this.open++;
      return marks2;
    }
    // Make sure all nodes above this.open are finished and added to
    // their parents
    closeExtra(openEnd = false) {
      let i2 = this.nodes.length - 1;
      if (i2 > this.open) {
        for (; i2 > this.open; i2--)
          this.nodes[i2 - 1].content.push(this.nodes[i2].finish(openEnd));
        this.nodes.length = this.open + 1;
      }
    }
    finish() {
      this.open = 0;
      this.closeExtra(this.isOpen);
      return this.nodes[0].finish(!!(this.isOpen || this.options.topOpen));
    }
    sync(to) {
      for (let i2 = this.open; i2 >= 0; i2--) {
        if (this.nodes[i2] == to) {
          this.open = i2;
          return true;
        } else if (this.localPreserveWS) {
          this.nodes[i2].options |= OPT_PRESERVE_WS;
        }
      }
      return false;
    }
    get currentPos() {
      this.closeExtra();
      let pos = 0;
      for (let i2 = this.open; i2 >= 0; i2--) {
        let content = this.nodes[i2].content;
        for (let j = content.length - 1; j >= 0; j--)
          pos += content[j].nodeSize;
        if (i2)
          pos++;
      }
      return pos;
    }
    findAtPoint(parent, offset) {
      if (this.find)
        for (let i2 = 0; i2 < this.find.length; i2++) {
          if (this.find[i2].node == parent && this.find[i2].offset == offset)
            this.find[i2].pos = this.currentPos;
        }
    }
    findInside(parent) {
      if (this.find)
        for (let i2 = 0; i2 < this.find.length; i2++) {
          if (this.find[i2].pos == null && parent.nodeType == 1 && parent.contains(this.find[i2].node))
            this.find[i2].pos = this.currentPos;
        }
    }
    findAround(parent, content, before) {
      if (parent != content && this.find)
        for (let i2 = 0; i2 < this.find.length; i2++) {
          if (this.find[i2].pos == null && parent.nodeType == 1 && parent.contains(this.find[i2].node)) {
            let pos = content.compareDocumentPosition(this.find[i2].node);
            if (pos & (before ? 2 : 4))
              this.find[i2].pos = this.currentPos;
          }
        }
    }
    findInText(textNode) {
      if (this.find)
        for (let i2 = 0; i2 < this.find.length; i2++) {
          if (this.find[i2].node == textNode)
            this.find[i2].pos = this.currentPos - (textNode.nodeValue.length - this.find[i2].offset);
        }
    }
    // Determines whether the given context string matches this context.
    matchesContext(context) {
      if (context.indexOf("|") > -1)
        return context.split(/\s*\|\s*/).some(this.matchesContext, this);
      let parts = context.split("/");
      let option = this.options.context;
      let useRoot = !this.isOpen && (!option || option.parent.type == this.nodes[0].type);
      let minDepth = -(option ? option.depth + 1 : 0) + (useRoot ? 0 : 1);
      let match = (i2, depth) => {
        for (; i2 >= 0; i2--) {
          let part = parts[i2];
          if (part == "") {
            if (i2 == parts.length - 1 || i2 == 0)
              continue;
            for (; depth >= minDepth; depth--)
              if (match(i2 - 1, depth))
                return true;
            return false;
          } else {
            let next = depth > 0 || depth == 0 && useRoot ? this.nodes[depth].type : option && depth >= minDepth ? option.node(depth - minDepth).type : null;
            if (!next || next.name != part && !next.isInGroup(part))
              return false;
            depth--;
          }
        }
        return true;
      };
      return match(parts.length - 1, this.open);
    }
    textblockFromContext() {
      let $context = this.options.context;
      if ($context)
        for (let d = $context.depth; d >= 0; d--) {
          let deflt = $context.node(d).contentMatchAt($context.indexAfter(d)).defaultType;
          if (deflt && deflt.isTextblock && deflt.defaultAttrs)
            return deflt;
        }
      for (let name in this.parser.schema.nodes) {
        let type = this.parser.schema.nodes[name];
        if (type.isTextblock && type.defaultAttrs)
          return type;
      }
    }
  };
  function normalizeList(dom) {
    for (let child = dom.firstChild, prevItem = null; child; child = child.nextSibling) {
      let name = child.nodeType == 1 ? child.nodeName.toLowerCase() : null;
      if (name && listTags.hasOwnProperty(name) && prevItem) {
        prevItem.appendChild(child);
        child = prevItem;
      } else if (name == "li") {
        prevItem = child;
      } else if (name) {
        prevItem = null;
      }
    }
  }
  function matches(dom, selector) {
    return (dom.matches || dom.msMatchesSelector || dom.webkitMatchesSelector || dom.mozMatchesSelector).call(dom, selector);
  }
  function copy(obj) {
    let copy2 = {};
    for (let prop in obj)
      copy2[prop] = obj[prop];
    return copy2;
  }
  function markMayApply(markType, nodeType) {
    let nodes2 = nodeType.schema.nodes;
    for (let name in nodes2) {
      let parent = nodes2[name];
      if (!parent.allowsMarkType(markType))
        continue;
      let seen = [], scan = (match) => {
        seen.push(match);
        for (let i2 = 0; i2 < match.edgeCount; i2++) {
          let { type, next } = match.edge(i2);
          if (type == nodeType)
            return true;
          if (seen.indexOf(next) < 0 && scan(next))
            return true;
        }
      };
      if (scan(parent.contentMatch))
        return true;
    }
  }
  var DOMSerializer = class _DOMSerializer {
    /**
    Create a serializer. `nodes` should map node names to functions
    that take a node and return a description of the corresponding
    DOM. `marks` does the same for mark names, but also gets an
    argument that tells it whether the mark's content is block or
    inline content (for typical use, it'll always be inline). A mark
    serializer may be `null` to indicate that marks of that type
    should not be serialized.
    */
    constructor(nodes2, marks2) {
      this.nodes = nodes2;
      this.marks = marks2;
    }
    /**
    Serialize the content of this fragment to a DOM fragment. When
    not in the browser, the `document` option, containing a DOM
    document, should be passed so that the serializer can create
    nodes.
    */
    serializeFragment(fragment, options = {}, target) {
      if (!target)
        target = doc(options).createDocumentFragment();
      let top = target, active = [];
      fragment.forEach((node) => {
        if (active.length || node.marks.length) {
          let keep = 0, rendered = 0;
          while (keep < active.length && rendered < node.marks.length) {
            let next = node.marks[rendered];
            if (!this.marks[next.type.name]) {
              rendered++;
              continue;
            }
            if (!next.eq(active[keep][0]) || next.type.spec.spanning === false)
              break;
            keep++;
            rendered++;
          }
          while (keep < active.length)
            top = active.pop()[1];
          while (rendered < node.marks.length) {
            let add = node.marks[rendered++];
            let markDOM = this.serializeMark(add, node.isInline, options);
            if (markDOM) {
              active.push([add, top]);
              top.appendChild(markDOM.dom);
              top = markDOM.contentDOM || markDOM.dom;
            }
          }
        }
        top.appendChild(this.serializeNodeInner(node, options));
      });
      return target;
    }
    /**
    @internal
    */
    serializeNodeInner(node, options) {
      if (node.isText)
        return doc(options).createTextNode(node.text);
      let { dom, contentDOM } = renderSpec(doc(options), this.nodes[node.type.name](node), null, node.attrs);
      if (contentDOM) {
        if (node.isLeaf)
          throw new RangeError("Content hole not allowed in a leaf node spec");
        this.serializeFragment(node.content, options, contentDOM);
      }
      return dom;
    }
    /**
    Serialize this node to a DOM node. This can be useful when you
    need to serialize a part of a document, as opposed to the whole
    document. To serialize a whole document, use
    [`serializeFragment`](https://prosemirror.net/docs/ref/#model.DOMSerializer.serializeFragment) on
    its [content](https://prosemirror.net/docs/ref/#model.Node.content).
    */
    serializeNode(node, options = {}) {
      let dom = this.serializeNodeInner(node, options);
      for (let i2 = node.marks.length - 1; i2 >= 0; i2--) {
        let wrap2 = this.serializeMark(node.marks[i2], node.isInline, options);
        if (wrap2) {
          (wrap2.contentDOM || wrap2.dom).appendChild(dom);
          dom = wrap2.dom;
        }
      }
      return dom;
    }
    /**
    @internal
    */
    serializeMark(mark, inline, options = {}) {
      let toDOM = this.marks[mark.type.name];
      return toDOM && renderSpec(doc(options), toDOM(mark, inline), null, mark.attrs);
    }
    static renderSpec(doc3, structure, xmlNS = null, blockArraysIn) {
      if (typeof structure == "string")
        return { dom: doc3.createTextNode(structure) };
      return renderSpec(doc3, structure, xmlNS, blockArraysIn);
    }
    /**
    Build a serializer using the [`toDOM`](https://prosemirror.net/docs/ref/#model.NodeSpec.toDOM)
    properties in a schema's node and mark specs.
    */
    static fromSchema(schema2) {
      return schema2.cached.domSerializer || (schema2.cached.domSerializer = new _DOMSerializer(this.nodesFromSchema(schema2), this.marksFromSchema(schema2)));
    }
    /**
    Gather the serializers in a schema's node specs into an object.
    This can be useful as a base to build a custom serializer from.
    */
    static nodesFromSchema(schema2) {
      let result = gatherToDOM(schema2.nodes);
      if (!result.text)
        result.text = (node) => node.text;
      return result;
    }
    /**
    Gather the serializers in a schema's mark specs into an object.
    */
    static marksFromSchema(schema2) {
      return gatherToDOM(schema2.marks);
    }
  };
  function gatherToDOM(obj) {
    let result = {};
    for (let name in obj) {
      let toDOM = obj[name].spec.toDOM;
      if (toDOM)
        result[name] = toDOM;
    }
    return result;
  }
  function doc(options) {
    return options.document || window.document;
  }
  var suspiciousAttributeCache = /* @__PURE__ */ new WeakMap();
  function suspiciousAttributes(attrs) {
    let value = suspiciousAttributeCache.get(attrs);
    if (value === void 0)
      suspiciousAttributeCache.set(attrs, value = suspiciousAttributesInner(attrs));
    return value;
  }
  function suspiciousAttributesInner(attrs) {
    let result = null;
    function scan(value) {
      if (value && typeof value == "object") {
        if (Array.isArray(value)) {
          if (typeof value[0] == "string") {
            if (!result)
              result = [];
            result.push(value);
          } else {
            for (let i2 = 0; i2 < value.length; i2++)
              scan(value[i2]);
          }
        } else {
          for (let prop in value)
            scan(value[prop]);
        }
      }
    }
    scan(attrs);
    return result;
  }
  function renderSpec(doc3, structure, xmlNS, blockArraysIn) {
    if (structure.nodeType == 1)
      return { dom: structure };
    if (structure.dom && structure.dom.nodeType == 1)
      return structure;
    let tagName = structure[0], suspicious;
    if (typeof tagName != "string")
      throw new RangeError("Invalid array passed to renderSpec");
    if (blockArraysIn && (suspicious = suspiciousAttributes(blockArraysIn)) && suspicious.indexOf(structure) > -1)
      throw new RangeError("Using an array from an attribute object as a DOM spec. This may be an attempted cross site scripting attack.");
    let space = tagName.indexOf(" ");
    if (space > 0) {
      xmlNS = tagName.slice(0, space);
      tagName = tagName.slice(space + 1);
    }
    let contentDOM;
    let dom = xmlNS ? doc3.createElementNS(xmlNS, tagName) : doc3.createElement(tagName);
    let attrs = structure[1], start = 1;
    if (attrs && typeof attrs == "object" && attrs.nodeType == null && !Array.isArray(attrs)) {
      start = 2;
      for (let name in attrs)
        if (attrs[name] != null) {
          let space2 = name.indexOf(" ");
          if (space2 > 0)
            dom.setAttributeNS(name.slice(0, space2), name.slice(space2 + 1), attrs[name]);
          else if (name == "style" && dom.style)
            dom.style.cssText = attrs[name];
          else
            dom.setAttribute(name, attrs[name]);
        }
    }
    for (let i2 = start; i2 < structure.length; i2++) {
      let child = structure[i2];
      if (child === 0) {
        if (i2 < structure.length - 1 || i2 > start)
          throw new RangeError("Content hole must be the only child of its parent node");
        return { dom, contentDOM: dom };
      } else if (typeof child == "string") {
        dom.appendChild(doc3.createTextNode(child));
      } else {
        let { dom: inner, contentDOM: innerContent } = renderSpec(doc3, child, xmlNS, blockArraysIn);
        dom.appendChild(inner);
        if (innerContent) {
          if (contentDOM)
            throw new RangeError("Multiple content holes");
          contentDOM = innerContent;
        }
      }
    }
    return { dom, contentDOM };
  }

  // node_modules/prosemirror-transform/dist/index.js
  var lower16 = 65535;
  var factor16 = Math.pow(2, 16);
  function makeRecover(index, offset) {
    return index + offset * factor16;
  }
  function recoverIndex(value) {
    return value & lower16;
  }
  function recoverOffset(value) {
    return (value - (value & lower16)) / factor16;
  }
  var DEL_BEFORE = 1;
  var DEL_AFTER = 2;
  var DEL_ACROSS = 4;
  var DEL_SIDE = 8;
  var MapResult = class {
    /**
    @internal
    */
    constructor(pos, delInfo, recover) {
      this.pos = pos;
      this.delInfo = delInfo;
      this.recover = recover;
    }
    /**
    Tells you whether the position was deleted, that is, whether the
    step removed the token on the side queried (via the `assoc`)
    argument from the document.
    */
    get deleted() {
      return (this.delInfo & DEL_SIDE) > 0;
    }
    /**
    Tells you whether the token before the mapped position was deleted.
    */
    get deletedBefore() {
      return (this.delInfo & (DEL_BEFORE | DEL_ACROSS)) > 0;
    }
    /**
    True when the token after the mapped position was deleted.
    */
    get deletedAfter() {
      return (this.delInfo & (DEL_AFTER | DEL_ACROSS)) > 0;
    }
    /**
    Tells whether any of the steps mapped through deletes across the
    position (including both the token before and after the
    position).
    */
    get deletedAcross() {
      return (this.delInfo & DEL_ACROSS) > 0;
    }
  };
  var StepMap = class _StepMap {
    /**
    Create a position map. The modifications to the document are
    represented as an array of numbers, in which each group of three
    represents a modified chunk as `[start, oldSize, newSize]`.
    */
    constructor(ranges, inverted = false) {
      this.ranges = ranges;
      this.inverted = inverted;
      if (!ranges.length && _StepMap.empty)
        return _StepMap.empty;
    }
    /**
    @internal
    */
    recover(value) {
      let diff = 0, index = recoverIndex(value);
      if (!this.inverted)
        for (let i2 = 0; i2 < index; i2++)
          diff += this.ranges[i2 * 3 + 2] - this.ranges[i2 * 3 + 1];
      return this.ranges[index * 3] + diff + recoverOffset(value);
    }
    mapResult(pos, assoc = 1) {
      return this._map(pos, assoc, false);
    }
    map(pos, assoc = 1) {
      return this._map(pos, assoc, true);
    }
    /**
    @internal
    */
    _map(pos, assoc, simple) {
      let diff = 0, oldIndex = this.inverted ? 2 : 1, newIndex = this.inverted ? 1 : 2;
      for (let i2 = 0; i2 < this.ranges.length; i2 += 3) {
        let start = this.ranges[i2] - (this.inverted ? diff : 0);
        if (start > pos)
          break;
        let oldSize = this.ranges[i2 + oldIndex], newSize = this.ranges[i2 + newIndex], end = start + oldSize;
        if (pos <= end) {
          let side = !oldSize ? assoc : pos == start ? -1 : pos == end ? 1 : assoc;
          let result = start + diff + (side < 0 ? 0 : newSize);
          if (simple)
            return result;
          let recover = pos == (assoc < 0 ? start : end) ? null : makeRecover(i2 / 3, pos - start);
          let del2 = pos == start ? DEL_AFTER : pos == end ? DEL_BEFORE : DEL_ACROSS;
          if (assoc < 0 ? pos != start : pos != end)
            del2 |= DEL_SIDE;
          return new MapResult(result, del2, recover);
        }
        diff += newSize - oldSize;
      }
      return simple ? pos + diff : new MapResult(pos + diff, 0, null);
    }
    /**
    @internal
    */
    touches(pos, recover) {
      let diff = 0, index = recoverIndex(recover);
      let oldIndex = this.inverted ? 2 : 1, newIndex = this.inverted ? 1 : 2;
      for (let i2 = 0; i2 < this.ranges.length; i2 += 3) {
        let start = this.ranges[i2] - (this.inverted ? diff : 0);
        if (start > pos)
          break;
        let oldSize = this.ranges[i2 + oldIndex], end = start + oldSize;
        if (pos <= end && i2 == index * 3)
          return true;
        diff += this.ranges[i2 + newIndex] - oldSize;
      }
      return false;
    }
    /**
    Calls the given function on each of the changed ranges included in
    this map.
    */
    forEach(f) {
      let oldIndex = this.inverted ? 2 : 1, newIndex = this.inverted ? 1 : 2;
      for (let i2 = 0, diff = 0; i2 < this.ranges.length; i2 += 3) {
        let start = this.ranges[i2], oldStart = start - (this.inverted ? diff : 0), newStart = start + (this.inverted ? 0 : diff);
        let oldSize = this.ranges[i2 + oldIndex], newSize = this.ranges[i2 + newIndex];
        f(oldStart, oldStart + oldSize, newStart, newStart + newSize);
        diff += newSize - oldSize;
      }
    }
    /**
    Create an inverted version of this map. The result can be used to
    map positions in the post-step document to the pre-step document.
    */
    invert() {
      return new _StepMap(this.ranges, !this.inverted);
    }
    /**
    @internal
    */
    toString() {
      return (this.inverted ? "-" : "") + JSON.stringify(this.ranges);
    }
    /**
    Create a map that moves all positions by offset `n` (which may be
    negative). This can be useful when applying steps meant for a
    sub-document to a larger document, or vice-versa.
    */
    static offset(n) {
      return n == 0 ? _StepMap.empty : new _StepMap(n < 0 ? [0, -n, 0] : [0, 0, n]);
    }
  };
  StepMap.empty = new StepMap([]);
  var Mapping = class _Mapping {
    /**
    Create a new mapping with the given position maps.
    */
    constructor(maps, mirror, from2 = 0, to = maps ? maps.length : 0) {
      this.mirror = mirror;
      this.from = from2;
      this.to = to;
      this._maps = maps || [];
      this.ownData = !(maps || mirror);
    }
    /**
    The step maps in this mapping.
    */
    get maps() {
      return this._maps;
    }
    /**
    Create a mapping that maps only through a part of this one.
    */
    slice(from2 = 0, to = this.maps.length) {
      return new _Mapping(this._maps, this.mirror, from2, to);
    }
    /**
    Add a step map to the end of this mapping. If `mirrors` is
    given, it should be the index of the step map that is the mirror
    image of this one.
    */
    appendMap(map2, mirrors) {
      if (!this.ownData) {
        this._maps = this._maps.slice();
        this.mirror = this.mirror && this.mirror.slice();
        this.ownData = true;
      }
      this.to = this._maps.push(map2);
      if (mirrors != null)
        this.setMirror(this._maps.length - 1, mirrors);
    }
    /**
    Add all the step maps in a given mapping to this one (preserving
    mirroring information).
    */
    appendMapping(mapping) {
      for (let i2 = 0, startSize = this._maps.length; i2 < mapping._maps.length; i2++) {
        let mirr = mapping.getMirror(i2);
        this.appendMap(mapping._maps[i2], mirr != null && mirr < i2 ? startSize + mirr : void 0);
      }
    }
    /**
    Finds the offset of the step map that mirrors the map at the
    given offset, in this mapping (as per the second argument to
    `appendMap`).
    */
    getMirror(n) {
      if (this.mirror) {
        for (let i2 = 0; i2 < this.mirror.length; i2++)
          if (this.mirror[i2] == n)
            return this.mirror[i2 + (i2 % 2 ? -1 : 1)];
      }
    }
    /**
    @internal
    */
    setMirror(n, m) {
      if (!this.mirror)
        this.mirror = [];
      this.mirror.push(n, m);
    }
    /**
    Append the inverse of the given mapping to this one.
    */
    appendMappingInverted(mapping) {
      for (let i2 = mapping.maps.length - 1, totalSize = this._maps.length + mapping._maps.length; i2 >= 0; i2--) {
        let mirr = mapping.getMirror(i2);
        this.appendMap(mapping._maps[i2].invert(), mirr != null && mirr > i2 ? totalSize - mirr - 1 : void 0);
      }
    }
    /**
    Create an inverted version of this mapping.
    */
    invert() {
      let inverse = new _Mapping();
      inverse.appendMappingInverted(this);
      return inverse;
    }
    /**
    Map a position through this mapping.
    */
    map(pos, assoc = 1) {
      if (this.mirror)
        return this._map(pos, assoc, true);
      for (let i2 = this.from; i2 < this.to; i2++)
        pos = this._maps[i2].map(pos, assoc);
      return pos;
    }
    /**
    Map a position through this mapping, returning a mapping
    result.
    */
    mapResult(pos, assoc = 1) {
      return this._map(pos, assoc, false);
    }
    /**
    @internal
    */
    _map(pos, assoc, simple) {
      let delInfo = 0;
      for (let i2 = this.from; i2 < this.to; i2++) {
        let map2 = this._maps[i2], result = map2.mapResult(pos, assoc);
        if (result.recover != null) {
          let corr = this.getMirror(i2);
          if (corr != null && corr > i2 && corr < this.to) {
            i2 = corr;
            pos = this._maps[corr].recover(result.recover);
            continue;
          }
        }
        delInfo |= result.delInfo;
        pos = result.pos;
      }
      return simple ? pos : new MapResult(pos, delInfo, null);
    }
  };
  var stepsByID = /* @__PURE__ */ Object.create(null);
  var Step = class {
    /**
    Get the step map that represents the changes made by this step,
    and which can be used to transform between positions in the old
    and the new document.
    */
    getMap() {
      return StepMap.empty;
    }
    /**
    Try to merge this step with another one, to be applied directly
    after it. Returns the merged step when possible, null if the
    steps can't be merged.
    */
    merge(other) {
      return null;
    }
    /**
    Deserialize a step from its JSON representation. Will call
    through to the step class' own implementation of this method.
    */
    static fromJSON(schema2, json) {
      if (!json || !json.stepType)
        throw new RangeError("Invalid input for Step.fromJSON");
      let type = stepsByID[json.stepType];
      if (!type)
        throw new RangeError(`No step type ${json.stepType} defined`);
      return type.fromJSON(schema2, json);
    }
    /**
    To be able to serialize steps to JSON, each step needs a string
    ID to attach to its JSON representation. Use this method to
    register an ID for your step classes. Try to pick something
    that's unlikely to clash with steps from other modules.
    */
    static jsonID(id, stepClass) {
      if (id in stepsByID)
        throw new RangeError("Duplicate use of step JSON ID " + id);
      stepsByID[id] = stepClass;
      stepClass.prototype.jsonID = id;
      return stepClass;
    }
  };
  var StepResult = class _StepResult {
    /**
    @internal
    */
    constructor(doc3, failed) {
      this.doc = doc3;
      this.failed = failed;
    }
    /**
    Create a successful step result.
    */
    static ok(doc3) {
      return new _StepResult(doc3, null);
    }
    /**
    Create a failed step result.
    */
    static fail(message) {
      return new _StepResult(null, message);
    }
    /**
    Call [`Node.replace`](https://prosemirror.net/docs/ref/#model.Node.replace) with the given
    arguments. Create a successful result if it succeeds, and a
    failed one if it throws a `ReplaceError`.
    */
    static fromReplace(doc3, from2, to, slice2) {
      try {
        return _StepResult.ok(doc3.replace(from2, to, slice2));
      } catch (e) {
        if (e instanceof ReplaceError)
          return _StepResult.fail(e.message);
        throw e;
      }
    }
  };
  function mapFragment(fragment, f, parent) {
    let mapped = [];
    for (let i2 = 0; i2 < fragment.childCount; i2++) {
      let child = fragment.child(i2);
      if (child.content.size)
        child = child.copy(mapFragment(child.content, f, child));
      if (child.isInline)
        child = f(child, parent, i2);
      mapped.push(child);
    }
    return Fragment.fromArray(mapped);
  }
  var AddMarkStep = class _AddMarkStep extends Step {
    /**
    Create a mark step.
    */
    constructor(from2, to, mark) {
      super();
      this.from = from2;
      this.to = to;
      this.mark = mark;
    }
    apply(doc3) {
      let oldSlice = doc3.slice(this.from, this.to), $from = doc3.resolve(this.from);
      let parent = $from.node($from.sharedDepth(this.to));
      let slice2 = new Slice(mapFragment(oldSlice.content, (node, parent2) => {
        if (!node.isAtom || !parent2.type.allowsMarkType(this.mark.type))
          return node;
        return node.mark(this.mark.addToSet(node.marks));
      }, parent), oldSlice.openStart, oldSlice.openEnd);
      return StepResult.fromReplace(doc3, this.from, this.to, slice2);
    }
    invert() {
      return new RemoveMarkStep(this.from, this.to, this.mark);
    }
    map(mapping) {
      let from2 = mapping.mapResult(this.from, 1), to = mapping.mapResult(this.to, -1);
      if (from2.deleted && to.deleted || from2.pos >= to.pos)
        return null;
      return new _AddMarkStep(from2.pos, to.pos, this.mark);
    }
    merge(other) {
      if (other instanceof _AddMarkStep && other.mark.eq(this.mark) && this.from <= other.to && this.to >= other.from)
        return new _AddMarkStep(Math.min(this.from, other.from), Math.max(this.to, other.to), this.mark);
      return null;
    }
    toJSON() {
      return {
        stepType: "addMark",
        mark: this.mark.toJSON(),
        from: this.from,
        to: this.to
      };
    }
    /**
    @internal
    */
    static fromJSON(schema2, json) {
      if (typeof json.from != "number" || typeof json.to != "number")
        throw new RangeError("Invalid input for AddMarkStep.fromJSON");
      return new _AddMarkStep(json.from, json.to, schema2.markFromJSON(json.mark));
    }
  };
  Step.jsonID("addMark", AddMarkStep);
  var RemoveMarkStep = class _RemoveMarkStep extends Step {
    /**
    Create a mark-removing step.
    */
    constructor(from2, to, mark) {
      super();
      this.from = from2;
      this.to = to;
      this.mark = mark;
    }
    apply(doc3) {
      let oldSlice = doc3.slice(this.from, this.to);
      let slice2 = new Slice(mapFragment(oldSlice.content, (node) => {
        return node.mark(this.mark.removeFromSet(node.marks));
      }, doc3), oldSlice.openStart, oldSlice.openEnd);
      return StepResult.fromReplace(doc3, this.from, this.to, slice2);
    }
    invert() {
      return new AddMarkStep(this.from, this.to, this.mark);
    }
    map(mapping) {
      let from2 = mapping.mapResult(this.from, 1), to = mapping.mapResult(this.to, -1);
      if (from2.deleted && to.deleted || from2.pos >= to.pos)
        return null;
      return new _RemoveMarkStep(from2.pos, to.pos, this.mark);
    }
    merge(other) {
      if (other instanceof _RemoveMarkStep && other.mark.eq(this.mark) && this.from <= other.to && this.to >= other.from)
        return new _RemoveMarkStep(Math.min(this.from, other.from), Math.max(this.to, other.to), this.mark);
      return null;
    }
    toJSON() {
      return {
        stepType: "removeMark",
        mark: this.mark.toJSON(),
        from: this.from,
        to: this.to
      };
    }
    /**
    @internal
    */
    static fromJSON(schema2, json) {
      if (typeof json.from != "number" || typeof json.to != "number")
        throw new RangeError("Invalid input for RemoveMarkStep.fromJSON");
      return new _RemoveMarkStep(json.from, json.to, schema2.markFromJSON(json.mark));
    }
  };
  Step.jsonID("removeMark", RemoveMarkStep);
  var AddNodeMarkStep = class _AddNodeMarkStep extends Step {
    /**
    Create a node mark step.
    */
    constructor(pos, mark) {
      super();
      this.pos = pos;
      this.mark = mark;
    }
    apply(doc3) {
      let node = doc3.nodeAt(this.pos);
      if (!node)
        return StepResult.fail("No node at mark step's position");
      let updated = node.type.create(node.attrs, null, this.mark.addToSet(node.marks));
      return StepResult.fromReplace(doc3, this.pos, this.pos + 1, new Slice(Fragment.from(updated), 0, node.isLeaf ? 0 : 1));
    }
    invert(doc3) {
      let node = doc3.nodeAt(this.pos);
      if (node) {
        let newSet = this.mark.addToSet(node.marks);
        if (newSet.length == node.marks.length) {
          for (let i2 = 0; i2 < node.marks.length; i2++)
            if (!node.marks[i2].isInSet(newSet))
              return new _AddNodeMarkStep(this.pos, node.marks[i2]);
          return new _AddNodeMarkStep(this.pos, this.mark);
        }
      }
      return new RemoveNodeMarkStep(this.pos, this.mark);
    }
    map(mapping) {
      let pos = mapping.mapResult(this.pos, 1);
      return pos.deletedAfter ? null : new _AddNodeMarkStep(pos.pos, this.mark);
    }
    toJSON() {
      return { stepType: "addNodeMark", pos: this.pos, mark: this.mark.toJSON() };
    }
    /**
    @internal
    */
    static fromJSON(schema2, json) {
      if (typeof json.pos != "number")
        throw new RangeError("Invalid input for AddNodeMarkStep.fromJSON");
      return new _AddNodeMarkStep(json.pos, schema2.markFromJSON(json.mark));
    }
  };
  Step.jsonID("addNodeMark", AddNodeMarkStep);
  var RemoveNodeMarkStep = class _RemoveNodeMarkStep extends Step {
    /**
    Create a mark-removing step.
    */
    constructor(pos, mark) {
      super();
      this.pos = pos;
      this.mark = mark;
    }
    apply(doc3) {
      let node = doc3.nodeAt(this.pos);
      if (!node)
        return StepResult.fail("No node at mark step's position");
      let updated = node.type.create(node.attrs, null, this.mark.removeFromSet(node.marks));
      return StepResult.fromReplace(doc3, this.pos, this.pos + 1, new Slice(Fragment.from(updated), 0, node.isLeaf ? 0 : 1));
    }
    invert(doc3) {
      let node = doc3.nodeAt(this.pos);
      if (!node || !this.mark.isInSet(node.marks))
        return this;
      return new AddNodeMarkStep(this.pos, this.mark);
    }
    map(mapping) {
      let pos = mapping.mapResult(this.pos, 1);
      return pos.deletedAfter ? null : new _RemoveNodeMarkStep(pos.pos, this.mark);
    }
    toJSON() {
      return { stepType: "removeNodeMark", pos: this.pos, mark: this.mark.toJSON() };
    }
    /**
    @internal
    */
    static fromJSON(schema2, json) {
      if (typeof json.pos != "number")
        throw new RangeError("Invalid input for RemoveNodeMarkStep.fromJSON");
      return new _RemoveNodeMarkStep(json.pos, schema2.markFromJSON(json.mark));
    }
  };
  Step.jsonID("removeNodeMark", RemoveNodeMarkStep);
  var ReplaceStep = class _ReplaceStep extends Step {
    /**
    The given `slice` should fit the 'gap' between `from` and
    `to`—the depths must line up, and the surrounding nodes must be
    able to be joined with the open sides of the slice. When
    `structure` is true, the step will fail if the content between
    from and to is not just a sequence of closing and then opening
    tokens (this is to guard against rebased replace steps
    overwriting something they weren't supposed to).
    */
    constructor(from2, to, slice2, structure = false) {
      super();
      this.from = from2;
      this.to = to;
      this.slice = slice2;
      this.structure = structure;
    }
    apply(doc3) {
      if (this.structure && contentBetween(doc3, this.from, this.to))
        return StepResult.fail("Structure replace would overwrite content");
      return StepResult.fromReplace(doc3, this.from, this.to, this.slice);
    }
    getMap() {
      return new StepMap([this.from, this.to - this.from, this.slice.size]);
    }
    invert(doc3) {
      return new _ReplaceStep(this.from, this.from + this.slice.size, doc3.slice(this.from, this.to));
    }
    map(mapping) {
      let to = mapping.mapResult(this.to, -1);
      let from2 = this.from == this.to && _ReplaceStep.MAP_BIAS < 0 ? to : mapping.mapResult(this.from, 1);
      if (from2.deletedAcross && to.deletedAcross)
        return null;
      return new _ReplaceStep(from2.pos, Math.max(from2.pos, to.pos), this.slice, this.structure);
    }
    merge(other) {
      if (!(other instanceof _ReplaceStep) || other.structure || this.structure)
        return null;
      if (this.from + this.slice.size == other.from && !this.slice.openEnd && !other.slice.openStart) {
        let slice2 = this.slice.size + other.slice.size == 0 ? Slice.empty : new Slice(this.slice.content.append(other.slice.content), this.slice.openStart, other.slice.openEnd);
        return new _ReplaceStep(this.from, this.to + (other.to - other.from), slice2, this.structure);
      } else if (other.to == this.from && !this.slice.openStart && !other.slice.openEnd) {
        let slice2 = this.slice.size + other.slice.size == 0 ? Slice.empty : new Slice(other.slice.content.append(this.slice.content), other.slice.openStart, this.slice.openEnd);
        return new _ReplaceStep(other.from, this.to, slice2, this.structure);
      } else {
        return null;
      }
    }
    toJSON() {
      let json = { stepType: "replace", from: this.from, to: this.to };
      if (this.slice.size)
        json.slice = this.slice.toJSON();
      if (this.structure)
        json.structure = true;
      return json;
    }
    /**
    @internal
    */
    static fromJSON(schema2, json) {
      if (typeof json.from != "number" || typeof json.to != "number")
        throw new RangeError("Invalid input for ReplaceStep.fromJSON");
      return new _ReplaceStep(json.from, json.to, Slice.fromJSON(schema2, json.slice), !!json.structure);
    }
  };
  ReplaceStep.MAP_BIAS = 1;
  Step.jsonID("replace", ReplaceStep);
  var ReplaceAroundStep = class _ReplaceAroundStep extends Step {
    /**
    Create a replace-around step with the given range and gap.
    `insert` should be the point in the slice into which the content
    of the gap should be moved. `structure` has the same meaning as
    it has in the [`ReplaceStep`](https://prosemirror.net/docs/ref/#transform.ReplaceStep) class.
    */
    constructor(from2, to, gapFrom, gapTo, slice2, insert, structure = false) {
      super();
      this.from = from2;
      this.to = to;
      this.gapFrom = gapFrom;
      this.gapTo = gapTo;
      this.slice = slice2;
      this.insert = insert;
      this.structure = structure;
    }
    apply(doc3) {
      if (this.structure && (contentBetween(doc3, this.from, this.gapFrom) || contentBetween(doc3, this.gapTo, this.to)))
        return StepResult.fail("Structure gap-replace would overwrite content");
      let gap = doc3.slice(this.gapFrom, this.gapTo);
      if (gap.openStart || gap.openEnd)
        return StepResult.fail("Gap is not a flat range");
      let inserted = this.slice.insertAt(this.insert, gap.content);
      if (!inserted)
        return StepResult.fail("Content does not fit in gap");
      return StepResult.fromReplace(doc3, this.from, this.to, inserted);
    }
    getMap() {
      return new StepMap([
        this.from,
        this.gapFrom - this.from,
        this.insert,
        this.gapTo,
        this.to - this.gapTo,
        this.slice.size - this.insert
      ]);
    }
    invert(doc3) {
      let gap = this.gapTo - this.gapFrom;
      return new _ReplaceAroundStep(this.from, this.from + this.slice.size + gap, this.from + this.insert, this.from + this.insert + gap, doc3.slice(this.from, this.to).removeBetween(this.gapFrom - this.from, this.gapTo - this.from), this.gapFrom - this.from, this.structure);
    }
    map(mapping) {
      let from2 = mapping.mapResult(this.from, 1), to = mapping.mapResult(this.to, -1);
      let gapFrom = this.from == this.gapFrom ? from2.pos : mapping.map(this.gapFrom, -1);
      let gapTo = this.to == this.gapTo ? to.pos : mapping.map(this.gapTo, 1);
      if (from2.deletedAcross && to.deletedAcross || gapFrom < from2.pos || gapTo > to.pos)
        return null;
      return new _ReplaceAroundStep(from2.pos, to.pos, gapFrom, gapTo, this.slice, this.insert, this.structure);
    }
    toJSON() {
      let json = {
        stepType: "replaceAround",
        from: this.from,
        to: this.to,
        gapFrom: this.gapFrom,
        gapTo: this.gapTo,
        insert: this.insert
      };
      if (this.slice.size)
        json.slice = this.slice.toJSON();
      if (this.structure)
        json.structure = true;
      return json;
    }
    /**
    @internal
    */
    static fromJSON(schema2, json) {
      if (typeof json.from != "number" || typeof json.to != "number" || typeof json.gapFrom != "number" || typeof json.gapTo != "number" || typeof json.insert != "number")
        throw new RangeError("Invalid input for ReplaceAroundStep.fromJSON");
      return new _ReplaceAroundStep(json.from, json.to, json.gapFrom, json.gapTo, Slice.fromJSON(schema2, json.slice), json.insert, !!json.structure);
    }
  };
  Step.jsonID("replaceAround", ReplaceAroundStep);
  function contentBetween(doc3, from2, to) {
    let $from = doc3.resolve(from2), dist = to - from2, depth = $from.depth;
    while (dist > 0 && depth > 0 && $from.indexAfter(depth) == $from.node(depth).childCount) {
      depth--;
      dist--;
    }
    if (dist > 0) {
      let next = $from.node(depth).maybeChild($from.indexAfter(depth));
      while (dist > 0) {
        if (!next || next.isLeaf)
          return true;
        next = next.firstChild;
        dist--;
      }
    }
    return false;
  }
  function addMark(tr, from2, to, mark) {
    let removed = [], added = [];
    let removing, adding;
    tr.doc.nodesBetween(from2, to, (node, pos, parent) => {
      if (!node.isInline)
        return;
      let marks2 = node.marks;
      if (!mark.isInSet(marks2) && parent.type.allowsMarkType(mark.type)) {
        let start = Math.max(pos, from2), end = Math.min(pos + node.nodeSize, to);
        let newSet = mark.addToSet(marks2);
        for (let i2 = 0; i2 < marks2.length; i2++) {
          if (!marks2[i2].isInSet(newSet)) {
            if (removing && removing.to == start && removing.mark.eq(marks2[i2]))
              removing.to = end;
            else
              removed.push(removing = new RemoveMarkStep(start, end, marks2[i2]));
          }
        }
        if (adding && adding.to == start)
          adding.to = end;
        else
          added.push(adding = new AddMarkStep(start, end, mark));
      }
    });
    removed.forEach((s) => tr.step(s));
    added.forEach((s) => tr.step(s));
  }
  function removeMark(tr, from2, to, mark) {
    let matched = [], step = 0;
    tr.doc.nodesBetween(from2, to, (node, pos) => {
      if (!node.isInline)
        return;
      step++;
      let toRemove = null;
      if (mark instanceof MarkType) {
        let set = node.marks, found2;
        while (found2 = mark.isInSet(set)) {
          (toRemove || (toRemove = [])).push(found2);
          set = found2.removeFromSet(set);
        }
      } else if (mark) {
        if (mark.isInSet(node.marks))
          toRemove = [mark];
      } else {
        toRemove = node.marks;
      }
      if (toRemove && toRemove.length) {
        let end = Math.min(pos + node.nodeSize, to);
        for (let i2 = 0; i2 < toRemove.length; i2++) {
          let style = toRemove[i2], found2;
          for (let j = 0; j < matched.length; j++) {
            let m = matched[j];
            if (m.step == step - 1 && style.eq(matched[j].style))
              found2 = m;
          }
          if (found2) {
            found2.to = end;
            found2.step = step;
          } else {
            matched.push({ style, from: Math.max(pos, from2), to: end, step });
          }
        }
      }
    });
    matched.forEach((m) => tr.step(new RemoveMarkStep(m.from, m.to, m.style)));
  }
  function clearIncompatible(tr, pos, parentType, match = parentType.contentMatch, clearNewlines = true) {
    let node = tr.doc.nodeAt(pos);
    let replSteps = [], cur = pos + 1;
    for (let i2 = 0; i2 < node.childCount; i2++) {
      let child = node.child(i2), end = cur + child.nodeSize;
      let allowed = match.matchType(child.type);
      if (!allowed) {
        replSteps.push(new ReplaceStep(cur, end, Slice.empty));
      } else {
        match = allowed;
        for (let j = 0; j < child.marks.length; j++)
          if (!parentType.allowsMarkType(child.marks[j].type))
            tr.step(new RemoveMarkStep(cur, end, child.marks[j]));
        if (clearNewlines && child.isText && parentType.whitespace != "pre") {
          let m, newline = /\r?\n|\r/g, slice2;
          while (m = newline.exec(child.text)) {
            if (!slice2)
              slice2 = new Slice(Fragment.from(parentType.schema.text(" ", parentType.allowedMarks(child.marks))), 0, 0);
            replSteps.push(new ReplaceStep(cur + m.index, cur + m.index + m[0].length, slice2));
          }
        }
      }
      cur = end;
    }
    if (!match.validEnd) {
      let fill = match.fillBefore(Fragment.empty, true);
      tr.replace(cur, cur, new Slice(fill, 0, 0));
    }
    for (let i2 = replSteps.length - 1; i2 >= 0; i2--)
      tr.step(replSteps[i2]);
  }
  function canCut(node, start, end) {
    return (start == 0 || node.canReplace(start, node.childCount)) && (end == node.childCount || node.canReplace(0, end));
  }
  function liftTarget(range) {
    let parent = range.parent;
    let content = parent.content.cutByIndex(range.startIndex, range.endIndex);
    for (let depth = range.depth, contentBefore = 0, contentAfter = 0; ; --depth) {
      let node = range.$from.node(depth);
      let index = range.$from.index(depth) + contentBefore, endIndex = range.$to.indexAfter(depth) - contentAfter;
      if (depth < range.depth && node.canReplace(index, endIndex, content))
        return depth;
      if (depth == 0 || node.type.spec.isolating || !canCut(node, index, endIndex))
        break;
      if (index)
        contentBefore = 1;
      if (endIndex < node.childCount)
        contentAfter = 1;
    }
    return null;
  }
  function lift(tr, range, target) {
    let { $from, $to, depth } = range;
    let gapStart = $from.before(depth + 1), gapEnd = $to.after(depth + 1);
    let start = gapStart, end = gapEnd;
    let before = Fragment.empty, openStart = 0;
    for (let d = depth, splitting = false; d > target; d--)
      if (splitting || $from.index(d) > 0) {
        splitting = true;
        before = Fragment.from($from.node(d).copy(before));
        openStart++;
      } else {
        start--;
      }
    let after = Fragment.empty, openEnd = 0;
    for (let d = depth, splitting = false; d > target; d--)
      if (splitting || $to.after(d + 1) < $to.end(d)) {
        splitting = true;
        after = Fragment.from($to.node(d).copy(after));
        openEnd++;
      } else {
        end++;
      }
    tr.step(new ReplaceAroundStep(start, end, gapStart, gapEnd, new Slice(before.append(after), openStart, openEnd), before.size - openStart, true));
  }
  function findWrapping(range, nodeType, attrs = null, innerRange = range) {
    let around = findWrappingOutside(range, nodeType);
    let inner = around && findWrappingInside(innerRange, nodeType);
    if (!inner)
      return null;
    return around.map(withAttrs).concat({ type: nodeType, attrs }).concat(inner.map(withAttrs));
  }
  function withAttrs(type) {
    return { type, attrs: null };
  }
  function findWrappingOutside(range, type) {
    let { parent, startIndex, endIndex } = range;
    let around = parent.contentMatchAt(startIndex).findWrapping(type);
    if (!around)
      return null;
    let outer = around.length ? around[0] : type;
    return parent.canReplaceWith(startIndex, endIndex, outer) ? around : null;
  }
  function findWrappingInside(range, type) {
    let { parent, startIndex, endIndex } = range;
    let inner = parent.child(startIndex);
    let inside = type.contentMatch.findWrapping(inner.type);
    if (!inside)
      return null;
    let lastType = inside.length ? inside[inside.length - 1] : type;
    let innerMatch = lastType.contentMatch;
    for (let i2 = startIndex; innerMatch && i2 < endIndex; i2++)
      innerMatch = innerMatch.matchType(parent.child(i2).type);
    if (!innerMatch || !innerMatch.validEnd)
      return null;
    return inside;
  }
  function wrap(tr, range, wrappers) {
    let content = Fragment.empty;
    for (let i2 = wrappers.length - 1; i2 >= 0; i2--) {
      if (content.size) {
        let match = wrappers[i2].type.contentMatch.matchFragment(content);
        if (!match || !match.validEnd)
          throw new RangeError("Wrapper type given to Transform.wrap does not form valid content of its parent wrapper");
      }
      content = Fragment.from(wrappers[i2].type.create(wrappers[i2].attrs, content));
    }
    let start = range.start, end = range.end;
    tr.step(new ReplaceAroundStep(start, end, start, end, new Slice(content, 0, 0), wrappers.length, true));
  }
  function setBlockType(tr, from2, to, type, attrs) {
    if (!type.isTextblock)
      throw new RangeError("Type given to setBlockType should be a textblock");
    let mapFrom = tr.steps.length;
    tr.doc.nodesBetween(from2, to, (node, pos) => {
      let attrsHere = typeof attrs == "function" ? attrs(node) : attrs;
      if (node.isTextblock && !node.hasMarkup(type, attrsHere) && canChangeType(tr.doc, tr.mapping.slice(mapFrom).map(pos), type)) {
        let convertNewlines = null;
        if (type.schema.linebreakReplacement) {
          let pre = type.whitespace == "pre", supportLinebreak = !!type.contentMatch.matchType(type.schema.linebreakReplacement);
          if (pre && !supportLinebreak)
            convertNewlines = false;
          else if (!pre && supportLinebreak)
            convertNewlines = true;
        }
        if (convertNewlines === false)
          replaceLinebreaks(tr, node, pos, mapFrom);
        clearIncompatible(tr, tr.mapping.slice(mapFrom).map(pos, 1), type, void 0, convertNewlines === null);
        let mapping = tr.mapping.slice(mapFrom);
        let startM = mapping.map(pos, 1), endM = mapping.map(pos + node.nodeSize, 1);
        tr.step(new ReplaceAroundStep(startM, endM, startM + 1, endM - 1, new Slice(Fragment.from(type.create(attrsHere, null, node.marks)), 0, 0), 1, true));
        if (convertNewlines === true)
          replaceNewlines(tr, node, pos, mapFrom);
        return false;
      }
    });
  }
  function replaceNewlines(tr, node, pos, mapFrom) {
    node.forEach((child, offset) => {
      if (child.isText) {
        let m, newline = /\r?\n|\r/g;
        while (m = newline.exec(child.text)) {
          let start = tr.mapping.slice(mapFrom).map(pos + 1 + offset + m.index);
          tr.replaceWith(start, start + 1, node.type.schema.linebreakReplacement.create());
        }
      }
    });
  }
  function replaceLinebreaks(tr, node, pos, mapFrom) {
    node.forEach((child, offset) => {
      if (child.type == child.type.schema.linebreakReplacement) {
        let start = tr.mapping.slice(mapFrom).map(pos + 1 + offset);
        tr.replaceWith(start, start + 1, node.type.schema.text("\n"));
      }
    });
  }
  function canChangeType(doc3, pos, type) {
    let $pos = doc3.resolve(pos), index = $pos.index();
    return $pos.parent.canReplaceWith(index, index + 1, type);
  }
  function setNodeMarkup(tr, pos, type, attrs, marks2) {
    let node = tr.doc.nodeAt(pos);
    if (!node)
      throw new RangeError("No node at given position");
    if (!type)
      type = node.type;
    let newNode = type.create(attrs, null, marks2 || node.marks);
    if (node.isLeaf)
      return tr.replaceWith(pos, pos + node.nodeSize, newNode);
    if (!type.validContent(node.content))
      throw new RangeError("Invalid content for node type " + type.name);
    tr.step(new ReplaceAroundStep(pos, pos + node.nodeSize, pos + 1, pos + node.nodeSize - 1, new Slice(Fragment.from(newNode), 0, 0), 1, true));
  }
  function canSplit(doc3, pos, depth = 1, typesAfter) {
    let $pos = doc3.resolve(pos), base2 = $pos.depth - depth;
    let innerType = typesAfter && typesAfter[typesAfter.length - 1] || $pos.parent;
    if (base2 < 0 || $pos.parent.type.spec.isolating || !$pos.parent.canReplace($pos.index(), $pos.parent.childCount) || !innerType.type.validContent($pos.parent.content.cutByIndex($pos.index(), $pos.parent.childCount)))
      return false;
    for (let d = $pos.depth - 1, i2 = depth - 2; d > base2; d--, i2--) {
      let node = $pos.node(d), index2 = $pos.index(d);
      if (node.type.spec.isolating)
        return false;
      let rest = node.content.cutByIndex(index2, node.childCount);
      let overrideChild = typesAfter && typesAfter[i2 + 1];
      if (overrideChild)
        rest = rest.replaceChild(0, overrideChild.type.create(overrideChild.attrs));
      let after = typesAfter && typesAfter[i2] || node;
      if (!node.canReplace(index2 + 1, node.childCount) || !after.type.validContent(rest))
        return false;
    }
    let index = $pos.indexAfter(base2);
    let baseType = typesAfter && typesAfter[0];
    return $pos.node(base2).canReplaceWith(index, index, baseType ? baseType.type : $pos.node(base2 + 1).type);
  }
  function split(tr, pos, depth = 1, typesAfter) {
    let $pos = tr.doc.resolve(pos), before = Fragment.empty, after = Fragment.empty;
    for (let d = $pos.depth, e = $pos.depth - depth, i2 = depth - 1; d > e; d--, i2--) {
      before = Fragment.from($pos.node(d).copy(before));
      let typeAfter = typesAfter && typesAfter[i2];
      after = Fragment.from(typeAfter ? typeAfter.type.create(typeAfter.attrs, after) : $pos.node(d).copy(after));
    }
    tr.step(new ReplaceStep(pos, pos, new Slice(before.append(after), depth, depth), true));
  }
  function canJoin(doc3, pos) {
    let $pos = doc3.resolve(pos), index = $pos.index();
    return joinable2($pos.nodeBefore, $pos.nodeAfter) && $pos.parent.canReplace(index, index + 1);
  }
  function canAppendWithSubstitutedLinebreaks(a, b) {
    if (!b.content.size)
      a.type.compatibleContent(b.type);
    let match = a.contentMatchAt(a.childCount);
    let { linebreakReplacement } = a.type.schema;
    for (let i2 = 0; i2 < b.childCount; i2++) {
      let child = b.child(i2);
      let type = child.type == linebreakReplacement ? a.type.schema.nodes.text : child.type;
      match = match.matchType(type);
      if (!match)
        return false;
      if (!a.type.allowsMarks(child.marks))
        return false;
    }
    return match.validEnd;
  }
  function joinable2(a, b) {
    return !!(a && b && !a.isLeaf && canAppendWithSubstitutedLinebreaks(a, b));
  }
  function join(tr, pos, depth) {
    let convertNewlines = null;
    let { linebreakReplacement } = tr.doc.type.schema;
    let $before = tr.doc.resolve(pos - depth), beforeType = $before.node().type;
    if (linebreakReplacement && beforeType.inlineContent) {
      let pre = beforeType.whitespace == "pre";
      let supportLinebreak = !!beforeType.contentMatch.matchType(linebreakReplacement);
      if (pre && !supportLinebreak)
        convertNewlines = false;
      else if (!pre && supportLinebreak)
        convertNewlines = true;
    }
    let mapFrom = tr.steps.length;
    if (convertNewlines === false) {
      let $after = tr.doc.resolve(pos + depth);
      replaceLinebreaks(tr, $after.node(), $after.before(), mapFrom);
    }
    if (beforeType.inlineContent)
      clearIncompatible(tr, pos + depth - 1, beforeType, $before.node().contentMatchAt($before.index()), convertNewlines == null);
    let mapping = tr.mapping.slice(mapFrom), start = mapping.map(pos - depth);
    tr.step(new ReplaceStep(start, mapping.map(pos + depth, -1), Slice.empty, true));
    if (convertNewlines === true) {
      let $full = tr.doc.resolve(start);
      replaceNewlines(tr, $full.node(), $full.before(), tr.steps.length);
    }
    return tr;
  }
  function insertPoint(doc3, pos, nodeType) {
    let $pos = doc3.resolve(pos);
    if ($pos.parent.canReplaceWith($pos.index(), $pos.index(), nodeType))
      return pos;
    if ($pos.parentOffset == 0)
      for (let d = $pos.depth - 1; d >= 0; d--) {
        let index = $pos.index(d);
        if ($pos.node(d).canReplaceWith(index, index, nodeType))
          return $pos.before(d + 1);
        if (index > 0)
          return null;
      }
    if ($pos.parentOffset == $pos.parent.content.size)
      for (let d = $pos.depth - 1; d >= 0; d--) {
        let index = $pos.indexAfter(d);
        if ($pos.node(d).canReplaceWith(index, index, nodeType))
          return $pos.after(d + 1);
        if (index < $pos.node(d).childCount)
          return null;
      }
    return null;
  }
  function dropPoint(doc3, pos, slice2) {
    let $pos = doc3.resolve(pos);
    if (!slice2.content.size)
      return pos;
    let content = slice2.content;
    for (let i2 = 0; i2 < slice2.openStart; i2++)
      content = content.firstChild.content;
    for (let pass = 1; pass <= (slice2.openStart == 0 && slice2.size ? 2 : 1); pass++) {
      for (let d = $pos.depth; d >= 0; d--) {
        let bias = d == $pos.depth ? 0 : $pos.pos <= ($pos.start(d + 1) + $pos.end(d + 1)) / 2 ? -1 : 1;
        let insertPos = $pos.index(d) + (bias > 0 ? 1 : 0);
        let parent = $pos.node(d), fits = false;
        if (pass == 1) {
          fits = parent.canReplace(insertPos, insertPos, content);
        } else {
          let wrapping = parent.contentMatchAt(insertPos).findWrapping(content.firstChild.type);
          fits = wrapping && parent.canReplaceWith(insertPos, insertPos, wrapping[0]);
        }
        if (fits)
          return bias == 0 ? $pos.pos : bias < 0 ? $pos.before(d + 1) : $pos.after(d + 1);
      }
    }
    return null;
  }
  function replaceStep(doc3, from2, to = from2, slice2 = Slice.empty) {
    if (from2 == to && !slice2.size)
      return null;
    let $from = doc3.resolve(from2), $to = doc3.resolve(to);
    if (fitsTrivially($from, $to, slice2))
      return new ReplaceStep(from2, to, slice2);
    return new Fitter($from, $to, slice2).fit();
  }
  function fitsTrivially($from, $to, slice2) {
    return !slice2.openStart && !slice2.openEnd && $from.start() == $to.start() && $from.parent.canReplace($from.index(), $to.index(), slice2.content);
  }
  var Fitter = class {
    constructor($from, $to, unplaced) {
      this.$from = $from;
      this.$to = $to;
      this.unplaced = unplaced;
      this.frontier = [];
      this.placed = Fragment.empty;
      for (let i2 = 0; i2 <= $from.depth; i2++) {
        let node = $from.node(i2);
        this.frontier.push({
          type: node.type,
          match: node.contentMatchAt($from.indexAfter(i2))
        });
      }
      for (let i2 = $from.depth; i2 > 0; i2--)
        this.placed = Fragment.from($from.node(i2).copy(this.placed));
    }
    get depth() {
      return this.frontier.length - 1;
    }
    fit() {
      while (this.unplaced.size) {
        let fit = this.findFittable();
        if (fit)
          this.placeNodes(fit);
        else
          this.openMore() || this.dropNode();
      }
      let moveInline = this.mustMoveInline(), placedSize = this.placed.size - this.depth - this.$from.depth;
      let $from = this.$from, $to = this.close(moveInline < 0 ? this.$to : $from.doc.resolve(moveInline));
      if (!$to)
        return null;
      let content = this.placed, openStart = $from.depth, openEnd = $to.depth;
      while (openStart && openEnd && content.childCount == 1) {
        content = content.firstChild.content;
        openStart--;
        openEnd--;
      }
      let slice2 = new Slice(content, openStart, openEnd);
      if (moveInline > -1)
        return new ReplaceAroundStep($from.pos, moveInline, this.$to.pos, this.$to.end(), slice2, placedSize);
      if (slice2.size || $from.pos != this.$to.pos)
        return new ReplaceStep($from.pos, $to.pos, slice2);
      return null;
    }
    // Find a position on the start spine of `this.unplaced` that has
    // content that can be moved somewhere on the frontier. Returns two
    // depths, one for the slice and one for the frontier.
    findFittable() {
      let startDepth = this.unplaced.openStart;
      for (let cur = this.unplaced.content, d = 0, openEnd = this.unplaced.openEnd; d < startDepth; d++) {
        let node = cur.firstChild;
        if (cur.childCount > 1)
          openEnd = 0;
        if (node.type.spec.isolating && openEnd <= d) {
          startDepth = d;
          break;
        }
        cur = node.content;
      }
      for (let pass = 1; pass <= 2; pass++) {
        for (let sliceDepth = pass == 1 ? startDepth : this.unplaced.openStart; sliceDepth >= 0; sliceDepth--) {
          let fragment, parent = null;
          if (sliceDepth) {
            parent = contentAt(this.unplaced.content, sliceDepth - 1).firstChild;
            fragment = parent.content;
          } else {
            fragment = this.unplaced.content;
          }
          let first = fragment.firstChild;
          for (let frontierDepth = this.depth; frontierDepth >= 0; frontierDepth--) {
            let { type, match } = this.frontier[frontierDepth], wrap2, inject = null;
            if (pass == 1 && (first ? match.matchType(first.type) || (inject = match.fillBefore(Fragment.from(first), false)) : parent && type.compatibleContent(parent.type)))
              return { sliceDepth, frontierDepth, parent, inject };
            else if (pass == 2 && first && (wrap2 = match.findWrapping(first.type)))
              return { sliceDepth, frontierDepth, parent, wrap: wrap2 };
            if (parent && match.matchType(parent.type))
              break;
          }
        }
      }
    }
    openMore() {
      let { content, openStart, openEnd } = this.unplaced;
      let inner = contentAt(content, openStart);
      if (!inner.childCount || inner.firstChild.isLeaf)
        return false;
      this.unplaced = new Slice(content, openStart + 1, Math.max(openEnd, inner.size + openStart >= content.size - openEnd ? openStart + 1 : 0));
      return true;
    }
    dropNode() {
      let { content, openStart, openEnd } = this.unplaced;
      let inner = contentAt(content, openStart);
      if (inner.childCount <= 1 && openStart > 0) {
        let openAtEnd = content.size - openStart <= openStart + inner.size;
        this.unplaced = new Slice(dropFromFragment(content, openStart - 1, 1), openStart - 1, openAtEnd ? openStart - 1 : openEnd);
      } else {
        this.unplaced = new Slice(dropFromFragment(content, openStart, 1), openStart, openEnd);
      }
    }
    // Move content from the unplaced slice at `sliceDepth` to the
    // frontier node at `frontierDepth`. Close that frontier node when
    // applicable.
    placeNodes({ sliceDepth, frontierDepth, parent, inject, wrap: wrap2 }) {
      while (this.depth > frontierDepth)
        this.closeFrontierNode();
      if (wrap2)
        for (let i2 = 0; i2 < wrap2.length; i2++)
          this.openFrontierNode(wrap2[i2]);
      let slice2 = this.unplaced, fragment = parent ? parent.content : slice2.content;
      let openStart = slice2.openStart - sliceDepth;
      let taken = 0, add = [];
      let { match, type } = this.frontier[frontierDepth];
      if (inject) {
        for (let i2 = 0; i2 < inject.childCount; i2++)
          add.push(inject.child(i2));
        match = match.matchFragment(inject);
      }
      let openEndCount = fragment.size + sliceDepth - (slice2.content.size - slice2.openEnd);
      while (taken < fragment.childCount) {
        let next = fragment.child(taken), matches2 = match.matchType(next.type);
        if (!matches2)
          break;
        taken++;
        if (taken > 1 || openStart == 0 || next.content.size) {
          match = matches2;
          add.push(closeNodeStart(next.mark(type.allowedMarks(next.marks)), taken == 1 ? openStart : 0, taken == fragment.childCount ? openEndCount : -1));
        }
      }
      let toEnd = taken == fragment.childCount;
      if (!toEnd)
        openEndCount = -1;
      this.placed = addToFragment(this.placed, frontierDepth, Fragment.from(add));
      this.frontier[frontierDepth].match = match;
      if (toEnd && openEndCount < 0 && parent && parent.type == this.frontier[this.depth].type && this.frontier.length > 1)
        this.closeFrontierNode();
      for (let i2 = 0, cur = fragment; i2 < openEndCount; i2++) {
        let node = cur.lastChild;
        this.frontier.push({ type: node.type, match: node.contentMatchAt(node.childCount) });
        cur = node.content;
      }
      this.unplaced = !toEnd ? new Slice(dropFromFragment(slice2.content, sliceDepth, taken), slice2.openStart, slice2.openEnd) : sliceDepth == 0 ? Slice.empty : new Slice(dropFromFragment(slice2.content, sliceDepth - 1, 1), sliceDepth - 1, openEndCount < 0 ? slice2.openEnd : sliceDepth - 1);
    }
    mustMoveInline() {
      if (!this.$to.parent.isTextblock)
        return -1;
      let top = this.frontier[this.depth], level;
      if (!top.type.isTextblock || !contentAfterFits(this.$to, this.$to.depth, top.type, top.match, false) || this.$to.depth == this.depth && (level = this.findCloseLevel(this.$to)) && level.depth == this.depth)
        return -1;
      let { depth } = this.$to, after = this.$to.after(depth);
      while (depth > 1 && after == this.$to.end(--depth))
        ++after;
      return after;
    }
    findCloseLevel($to) {
      scan: for (let i2 = Math.min(this.depth, $to.depth); i2 >= 0; i2--) {
        let { match, type } = this.frontier[i2];
        let dropInner = i2 < $to.depth && $to.end(i2 + 1) == $to.pos + ($to.depth - (i2 + 1));
        let fit = contentAfterFits($to, i2, type, match, dropInner);
        if (!fit)
          continue;
        for (let d = i2 - 1; d >= 0; d--) {
          let { match: match2, type: type2 } = this.frontier[d];
          let matches2 = contentAfterFits($to, d, type2, match2, true);
          if (!matches2 || matches2.childCount)
            continue scan;
        }
        return { depth: i2, fit, move: dropInner ? $to.doc.resolve($to.after(i2 + 1)) : $to };
      }
    }
    close($to) {
      let close2 = this.findCloseLevel($to);
      if (!close2)
        return null;
      while (this.depth > close2.depth)
        this.closeFrontierNode();
      if (close2.fit.childCount)
        this.placed = addToFragment(this.placed, close2.depth, close2.fit);
      $to = close2.move;
      for (let d = close2.depth + 1; d <= $to.depth; d++) {
        let node = $to.node(d), add = node.type.contentMatch.fillBefore(node.content, true, $to.index(d));
        this.openFrontierNode(node.type, node.attrs, add);
      }
      return $to;
    }
    openFrontierNode(type, attrs = null, content) {
      let top = this.frontier[this.depth];
      top.match = top.match.matchType(type);
      this.placed = addToFragment(this.placed, this.depth, Fragment.from(type.create(attrs, content)));
      this.frontier.push({ type, match: type.contentMatch });
    }
    closeFrontierNode() {
      let open = this.frontier.pop();
      let add = open.match.fillBefore(Fragment.empty, true);
      if (add.childCount)
        this.placed = addToFragment(this.placed, this.frontier.length, add);
    }
  };
  function dropFromFragment(fragment, depth, count) {
    if (depth == 0)
      return fragment.cutByIndex(count, fragment.childCount);
    return fragment.replaceChild(0, fragment.firstChild.copy(dropFromFragment(fragment.firstChild.content, depth - 1, count)));
  }
  function addToFragment(fragment, depth, content) {
    if (depth == 0)
      return fragment.append(content);
    return fragment.replaceChild(fragment.childCount - 1, fragment.lastChild.copy(addToFragment(fragment.lastChild.content, depth - 1, content)));
  }
  function contentAt(fragment, depth) {
    for (let i2 = 0; i2 < depth; i2++)
      fragment = fragment.firstChild.content;
    return fragment;
  }
  function closeNodeStart(node, openStart, openEnd) {
    if (openStart <= 0)
      return node;
    let frag = node.content;
    if (openStart > 1)
      frag = frag.replaceChild(0, closeNodeStart(frag.firstChild, openStart - 1, frag.childCount == 1 ? openEnd - 1 : 0));
    if (openStart > 0) {
      frag = node.type.contentMatch.fillBefore(frag).append(frag);
      if (openEnd <= 0)
        frag = frag.append(node.type.contentMatch.matchFragment(frag).fillBefore(Fragment.empty, true));
    }
    return node.copy(frag);
  }
  function contentAfterFits($to, depth, type, match, open) {
    let node = $to.node(depth), index = open ? $to.indexAfter(depth) : $to.index(depth);
    if (index == node.childCount && !type.compatibleContent(node.type))
      return null;
    let fit = match.fillBefore(node.content, true, index);
    return fit && !invalidMarks(type, node.content, index) ? fit : null;
  }
  function invalidMarks(type, fragment, start) {
    for (let i2 = start; i2 < fragment.childCount; i2++)
      if (!type.allowsMarks(fragment.child(i2).marks))
        return true;
    return false;
  }
  function definesContent(type) {
    return type.spec.defining || type.spec.definingForContent;
  }
  function replaceRange(tr, from2, to, slice2) {
    if (!slice2.size)
      return tr.deleteRange(from2, to);
    let $from = tr.doc.resolve(from2), $to = tr.doc.resolve(to);
    if (fitsTrivially($from, $to, slice2))
      return tr.step(new ReplaceStep(from2, to, slice2));
    let targetDepths = coveredDepths($from, $to);
    if (targetDepths[targetDepths.length - 1] == 0)
      targetDepths.pop();
    let preferredTarget = -($from.depth + 1);
    targetDepths.unshift(preferredTarget);
    for (let d = $from.depth, pos = $from.pos - 1; d > 0; d--, pos--) {
      let spec = $from.node(d).type.spec;
      if (spec.defining || spec.definingAsContext || spec.isolating)
        break;
      if (targetDepths.indexOf(d) > -1)
        preferredTarget = d;
      else if ($from.before(d) == pos)
        targetDepths.splice(1, 0, -d);
    }
    let preferredTargetIndex = targetDepths.indexOf(preferredTarget);
    let leftNodes = [], preferredDepth = slice2.openStart;
    for (let content = slice2.content, i2 = 0; ; i2++) {
      let node = content.firstChild;
      leftNodes.push(node);
      if (i2 == slice2.openStart)
        break;
      content = node.content;
    }
    for (let d = preferredDepth - 1; d >= 0; d--) {
      let leftNode = leftNodes[d], def = definesContent(leftNode.type);
      if (def && !leftNode.sameMarkup($from.node(Math.abs(preferredTarget) - 1)))
        preferredDepth = d;
      else if (def || !leftNode.type.isTextblock)
        break;
    }
    for (let j = slice2.openStart; j >= 0; j--) {
      let openDepth = (j + preferredDepth + 1) % (slice2.openStart + 1);
      let insert = leftNodes[openDepth];
      if (!insert)
        continue;
      for (let i2 = 0; i2 < targetDepths.length; i2++) {
        let targetDepth = targetDepths[(i2 + preferredTargetIndex) % targetDepths.length], expand = true;
        if (targetDepth < 0) {
          expand = false;
          targetDepth = -targetDepth;
        }
        let parent = $from.node(targetDepth - 1), index = $from.index(targetDepth - 1);
        if (parent.canReplaceWith(index, index, insert.type, insert.marks))
          return tr.replace($from.before(targetDepth), expand ? $to.after(targetDepth) : to, new Slice(closeFragment(slice2.content, 0, slice2.openStart, openDepth), openDepth, slice2.openEnd));
      }
    }
    let startSteps = tr.steps.length;
    for (let i2 = targetDepths.length - 1; i2 >= 0; i2--) {
      tr.replace(from2, to, slice2);
      if (tr.steps.length > startSteps)
        break;
      let depth = targetDepths[i2];
      if (depth < 0)
        continue;
      from2 = $from.before(depth);
      to = $to.after(depth);
    }
  }
  function closeFragment(fragment, depth, oldOpen, newOpen, parent) {
    if (depth < oldOpen) {
      let first = fragment.firstChild;
      fragment = fragment.replaceChild(0, first.copy(closeFragment(first.content, depth + 1, oldOpen, newOpen, first)));
    }
    if (depth > newOpen) {
      let match = parent.contentMatchAt(0);
      let start = match.fillBefore(fragment).append(fragment);
      fragment = start.append(match.matchFragment(start).fillBefore(Fragment.empty, true));
    }
    return fragment;
  }
  function replaceRangeWith(tr, from2, to, node) {
    if (!node.isInline && from2 == to && tr.doc.resolve(from2).parent.content.size) {
      let point = insertPoint(tr.doc, from2, node.type);
      if (point != null)
        from2 = to = point;
    }
    tr.replaceRange(from2, to, new Slice(Fragment.from(node), 0, 0));
  }
  function deleteRange(tr, from2, to) {
    let $from = tr.doc.resolve(from2), $to = tr.doc.resolve(to);
    if ($from.parent.isTextblock && $to.parent.isTextblock && $from.start() != $to.start() && $from.parentOffset == 0 && $to.parentOffset == 0) {
      let shared = $from.sharedDepth(to), isolated = false;
      for (let d = $from.depth; d > shared; d--)
        if ($from.node(d).type.spec.isolating)
          isolated = true;
      for (let d = $to.depth; d > shared; d--)
        if ($to.node(d).type.spec.isolating)
          isolated = true;
      if (!isolated) {
        for (let d = $from.depth; d > 0 && from2 == $from.start(d); d--)
          from2 = $from.before(d);
        for (let d = $to.depth; d > 0 && to == $to.start(d); d--)
          to = $to.before(d);
        $from = tr.doc.resolve(from2);
        $to = tr.doc.resolve(to);
      }
    }
    let covered = coveredDepths($from, $to);
    for (let i2 = 0; i2 < covered.length; i2++) {
      let depth = covered[i2], last = i2 == covered.length - 1;
      if (last && depth == 0 || $from.node(depth).type.contentMatch.validEnd)
        return tr.delete($from.start(depth), $to.end(depth));
      if (depth > 0 && (last || $from.node(depth - 1).canReplace($from.index(depth - 1), $to.indexAfter(depth - 1))))
        return tr.delete($from.before(depth), $to.after(depth));
    }
    for (let d = 1; d <= $from.depth && d <= $to.depth; d++) {
      if (from2 - $from.start(d) == $from.depth - d && to > $from.end(d) && $to.end(d) - to != $to.depth - d && $from.start(d - 1) == $to.start(d - 1) && $from.node(d - 1).canReplace($from.index(d - 1), $to.index(d - 1)))
        return tr.delete($from.before(d), to);
    }
    tr.delete(from2, to);
  }
  function coveredDepths($from, $to) {
    let result = [], minDepth = Math.min($from.depth, $to.depth);
    for (let d = minDepth; d >= 0; d--) {
      let start = $from.start(d);
      if (start < $from.pos - ($from.depth - d) || $to.end(d) > $to.pos + ($to.depth - d) || $from.node(d).type.spec.isolating || $to.node(d).type.spec.isolating)
        break;
      if (start == $to.start(d) || d == $from.depth && d == $to.depth && $from.parent.inlineContent && $to.parent.inlineContent && d && $to.start(d - 1) == start - 1)
        result.push(d);
    }
    return result;
  }
  var AttrStep = class _AttrStep extends Step {
    /**
    Construct an attribute step.
    */
    constructor(pos, attr, value) {
      super();
      this.pos = pos;
      this.attr = attr;
      this.value = value;
    }
    apply(doc3) {
      let node = doc3.nodeAt(this.pos);
      if (!node)
        return StepResult.fail("No node at attribute step's position");
      let attrs = /* @__PURE__ */ Object.create(null);
      for (let name in node.attrs)
        attrs[name] = node.attrs[name];
      attrs[this.attr] = this.value;
      let updated = node.type.create(attrs, null, node.marks);
      return StepResult.fromReplace(doc3, this.pos, this.pos + 1, new Slice(Fragment.from(updated), 0, node.isLeaf ? 0 : 1));
    }
    getMap() {
      return StepMap.empty;
    }
    invert(doc3) {
      return new _AttrStep(this.pos, this.attr, doc3.nodeAt(this.pos).attrs[this.attr]);
    }
    map(mapping) {
      let pos = mapping.mapResult(this.pos, 1);
      return pos.deletedAfter ? null : new _AttrStep(pos.pos, this.attr, this.value);
    }
    toJSON() {
      return { stepType: "attr", pos: this.pos, attr: this.attr, value: this.value };
    }
    static fromJSON(schema2, json) {
      if (typeof json.pos != "number" || typeof json.attr != "string")
        throw new RangeError("Invalid input for AttrStep.fromJSON");
      return new _AttrStep(json.pos, json.attr, json.value);
    }
  };
  Step.jsonID("attr", AttrStep);
  var DocAttrStep = class _DocAttrStep extends Step {
    /**
    Construct an attribute step.
    */
    constructor(attr, value) {
      super();
      this.attr = attr;
      this.value = value;
    }
    apply(doc3) {
      let attrs = /* @__PURE__ */ Object.create(null);
      for (let name in doc3.attrs)
        attrs[name] = doc3.attrs[name];
      attrs[this.attr] = this.value;
      let updated = doc3.type.create(attrs, doc3.content, doc3.marks);
      return StepResult.ok(updated);
    }
    getMap() {
      return StepMap.empty;
    }
    invert(doc3) {
      return new _DocAttrStep(this.attr, doc3.attrs[this.attr]);
    }
    map(mapping) {
      return this;
    }
    toJSON() {
      return { stepType: "docAttr", attr: this.attr, value: this.value };
    }
    static fromJSON(schema2, json) {
      if (typeof json.attr != "string")
        throw new RangeError("Invalid input for DocAttrStep.fromJSON");
      return new _DocAttrStep(json.attr, json.value);
    }
  };
  Step.jsonID("docAttr", DocAttrStep);
  var TransformError = class extends Error {
  };
  TransformError = function TransformError2(message) {
    let err = Error.call(this, message);
    err.__proto__ = TransformError2.prototype;
    return err;
  };
  TransformError.prototype = Object.create(Error.prototype);
  TransformError.prototype.constructor = TransformError;
  TransformError.prototype.name = "TransformError";
  var Transform = class {
    /**
    Create a transform that starts with the given document.
    */
    constructor(doc3) {
      this.doc = doc3;
      this.steps = [];
      this.docs = [];
      this.mapping = new Mapping();
    }
    /**
    The starting document.
    */
    get before() {
      return this.docs.length ? this.docs[0] : this.doc;
    }
    /**
    Apply a new step in this transform, saving the result. Throws an
    error when the step fails.
    */
    step(step) {
      let result = this.maybeStep(step);
      if (result.failed)
        throw new TransformError(result.failed);
      return this;
    }
    /**
    Try to apply a step in this transformation, ignoring it if it
    fails. Returns the step result.
    */
    maybeStep(step) {
      let result = step.apply(this.doc);
      if (!result.failed)
        this.addStep(step, result.doc);
      return result;
    }
    /**
    True when the document has been changed (when there are any
    steps).
    */
    get docChanged() {
      return this.steps.length > 0;
    }
    /**
    Return a single range, in post-transform document positions,
    that covers all content changed by this transform. Returns null
    if no replacements are made. Note that this will ignore changes
    that add/remove marks without replacing the underlying content.
    */
    changedRange() {
      let from2 = 1e9, to = -1e9;
      for (let i2 = 0; i2 < this.mapping.maps.length; i2++) {
        let map2 = this.mapping.maps[i2];
        if (i2) {
          from2 = map2.map(from2, 1);
          to = map2.map(to, -1);
        }
        map2.forEach((_f, _t, fromB, toB) => {
          from2 = Math.min(from2, fromB);
          to = Math.max(to, toB);
        });
      }
      return from2 == 1e9 ? null : { from: from2, to };
    }
    /**
    @internal
    */
    addStep(step, doc3) {
      this.docs.push(this.doc);
      this.steps.push(step);
      this.mapping.appendMap(step.getMap());
      this.doc = doc3;
    }
    /**
    Replace the part of the document between `from` and `to` with the
    given `slice`.
    */
    replace(from2, to = from2, slice2 = Slice.empty) {
      let step = replaceStep(this.doc, from2, to, slice2);
      if (step)
        this.step(step);
      return this;
    }
    /**
    Replace the given range with the given content, which may be a
    fragment, node, or array of nodes.
    */
    replaceWith(from2, to, content) {
      return this.replace(from2, to, new Slice(Fragment.from(content), 0, 0));
    }
    /**
    Delete the content between the given positions.
    */
    delete(from2, to) {
      return this.replace(from2, to, Slice.empty);
    }
    /**
    Insert the given content at the given position.
    */
    insert(pos, content) {
      return this.replaceWith(pos, pos, content);
    }
    /**
    Replace a range of the document with a given slice, using
    `from`, `to`, and the slice's
    [`openStart`](https://prosemirror.net/docs/ref/#model.Slice.openStart) property as hints, rather
    than fixed start and end points. This method may grow the
    replaced area or close open nodes in the slice in order to get a
    fit that is more in line with WYSIWYG expectations, by dropping
    fully covered parent nodes of the replaced region when they are
    marked [non-defining as
    context](https://prosemirror.net/docs/ref/#model.NodeSpec.definingAsContext), or including an
    open parent node from the slice that _is_ marked as [defining
    its content](https://prosemirror.net/docs/ref/#model.NodeSpec.definingForContent).
    
    This is the method, for example, to handle paste. The similar
    [`replace`](https://prosemirror.net/docs/ref/#transform.Transform.replace) method is a more
    primitive tool which will _not_ move the start and end of its given
    range, and is useful in situations where you need more precise
    control over what happens.
    */
    replaceRange(from2, to, slice2) {
      replaceRange(this, from2, to, slice2);
      return this;
    }
    /**
    Replace the given range with a node, but use `from` and `to` as
    hints, rather than precise positions. When from and to are the same
    and are at the start or end of a parent node in which the given
    node doesn't fit, this method may _move_ them out towards a parent
    that does allow the given node to be placed. When the given range
    completely covers a parent node, this method may completely replace
    that parent node.
    */
    replaceRangeWith(from2, to, node) {
      replaceRangeWith(this, from2, to, node);
      return this;
    }
    /**
    Delete the given range, expanding it to cover fully covered
    parent nodes until a valid replace is found.
    */
    deleteRange(from2, to) {
      deleteRange(this, from2, to);
      return this;
    }
    /**
    Split the content in the given range off from its parent, if there
    is sibling content before or after it, and move it up the tree to
    the depth specified by `target`. You'll probably want to use
    [`liftTarget`](https://prosemirror.net/docs/ref/#transform.liftTarget) to compute `target`, to make
    sure the lift is valid.
    */
    lift(range, target) {
      lift(this, range, target);
      return this;
    }
    /**
    Join the blocks around the given position. If depth is 2, their
    last and first siblings are also joined, and so on.
    */
    join(pos, depth = 1) {
      join(this, pos, depth);
      return this;
    }
    /**
    Wrap the given [range](https://prosemirror.net/docs/ref/#model.NodeRange) in the given set of wrappers.
    The wrappers are assumed to be valid in this position, and should
    probably be computed with [`findWrapping`](https://prosemirror.net/docs/ref/#transform.findWrapping).
    */
    wrap(range, wrappers) {
      wrap(this, range, wrappers);
      return this;
    }
    /**
    Set the type of all textblocks (partly) between `from` and `to` to
    the given node type with the given attributes.
    */
    setBlockType(from2, to = from2, type, attrs = null) {
      setBlockType(this, from2, to, type, attrs);
      return this;
    }
    /**
    Change the type, attributes, and/or marks of the node at `pos`.
    When `type` isn't given, the existing node type is preserved,
    */
    setNodeMarkup(pos, type, attrs = null, marks2) {
      setNodeMarkup(this, pos, type, attrs, marks2);
      return this;
    }
    /**
    Set a single attribute on a given node to a new value.
    The `pos` addresses the document content. Use `setDocAttribute`
    to set attributes on the document itself.
    */
    setNodeAttribute(pos, attr, value) {
      this.step(new AttrStep(pos, attr, value));
      return this;
    }
    /**
    Set a single attribute on the document to a new value.
    */
    setDocAttribute(attr, value) {
      this.step(new DocAttrStep(attr, value));
      return this;
    }
    /**
    Add a mark to the node at position `pos`.
    */
    addNodeMark(pos, mark) {
      this.step(new AddNodeMarkStep(pos, mark));
      return this;
    }
    /**
    Remove a mark (or all marks of the given type) from the node at
    position `pos`.
    */
    removeNodeMark(pos, mark) {
      let node = this.doc.nodeAt(pos);
      if (!node)
        throw new RangeError("No node at position " + pos);
      if (mark instanceof Mark) {
        if (mark.isInSet(node.marks))
          this.step(new RemoveNodeMarkStep(pos, mark));
      } else {
        let set = node.marks, found2, steps = [];
        while (found2 = mark.isInSet(set)) {
          steps.push(new RemoveNodeMarkStep(pos, found2));
          set = found2.removeFromSet(set);
        }
        for (let i2 = steps.length - 1; i2 >= 0; i2--)
          this.step(steps[i2]);
      }
      return this;
    }
    /**
    Split the node at the given position, and optionally, if `depth` is
    greater than one, any number of nodes above that. By default, the
    parts split off will inherit the node type of the original node.
    This can be changed by passing an array of types and attributes to
    use after the split (with the outermost nodes coming first).
    */
    split(pos, depth = 1, typesAfter) {
      split(this, pos, depth, typesAfter);
      return this;
    }
    /**
    Add the given mark to the inline content between `from` and `to`.
    */
    addMark(from2, to, mark) {
      addMark(this, from2, to, mark);
      return this;
    }
    /**
    Remove marks from inline nodes between `from` and `to`. When
    `mark` is a single mark, remove precisely that mark. When it is
    a mark type, remove all marks of that type. When it is null,
    remove all marks of any type.
    */
    removeMark(from2, to, mark) {
      removeMark(this, from2, to, mark);
      return this;
    }
    /**
    Removes all marks and nodes from the content of the node at
    `pos` that don't match the given new parent node type. Accepts
    an optional starting [content match](https://prosemirror.net/docs/ref/#model.ContentMatch) as
    third argument.
    */
    clearIncompatible(pos, parentType, match) {
      clearIncompatible(this, pos, parentType, match);
      return this;
    }
  };

  // node_modules/prosemirror-state/dist/index.js
  var classesById = /* @__PURE__ */ Object.create(null);
  var Selection = class {
    /**
    Initialize a selection with the head and anchor and ranges. If no
    ranges are given, constructs a single range across `$anchor` and
    `$head`.
    */
    constructor($anchor, $head, ranges) {
      this.$anchor = $anchor;
      this.$head = $head;
      this.ranges = ranges || [new SelectionRange($anchor.min($head), $anchor.max($head))];
    }
    /**
    The selection's anchor, as an unresolved position.
    */
    get anchor() {
      return this.$anchor.pos;
    }
    /**
    The selection's head.
    */
    get head() {
      return this.$head.pos;
    }
    /**
    The lower bound of the selection's main range.
    */
    get from() {
      return this.$from.pos;
    }
    /**
    The upper bound of the selection's main range.
    */
    get to() {
      return this.$to.pos;
    }
    /**
    The resolved lower  bound of the selection's main range.
    */
    get $from() {
      return this.ranges[0].$from;
    }
    /**
    The resolved upper bound of the selection's main range.
    */
    get $to() {
      return this.ranges[0].$to;
    }
    /**
    Indicates whether the selection contains any content.
    */
    get empty() {
      let ranges = this.ranges;
      for (let i2 = 0; i2 < ranges.length; i2++)
        if (ranges[i2].$from.pos != ranges[i2].$to.pos)
          return false;
      return true;
    }
    /**
    Get the content of this selection as a slice.
    */
    content() {
      return this.$from.doc.slice(this.from, this.to, true);
    }
    /**
    Replace the selection with a slice or, if no slice is given,
    delete the selection. Will append to the given transaction.
    */
    replace(tr, content = Slice.empty) {
      let lastNode = content.content.lastChild, lastParent = null;
      for (let i2 = 0; i2 < content.openEnd; i2++) {
        lastParent = lastNode;
        lastNode = lastNode.lastChild;
      }
      let mapFrom = tr.steps.length, ranges = this.ranges;
      for (let i2 = 0; i2 < ranges.length; i2++) {
        let { $from, $to } = ranges[i2], mapping = tr.mapping.slice(mapFrom);
        tr.replaceRange(mapping.map($from.pos), mapping.map($to.pos), i2 ? Slice.empty : content);
        if (i2 == 0)
          selectionToInsertionEnd(tr, mapFrom, (lastNode ? lastNode.isInline : lastParent && lastParent.isTextblock) ? -1 : 1);
      }
    }
    /**
    Replace the selection with the given node, appending the changes
    to the given transaction.
    */
    replaceWith(tr, node) {
      let mapFrom = tr.steps.length, ranges = this.ranges;
      for (let i2 = 0; i2 < ranges.length; i2++) {
        let { $from, $to } = ranges[i2], mapping = tr.mapping.slice(mapFrom);
        let from2 = mapping.map($from.pos), to = mapping.map($to.pos);
        if (i2) {
          tr.deleteRange(from2, to);
        } else {
          tr.replaceRangeWith(from2, to, node);
          selectionToInsertionEnd(tr, mapFrom, node.isInline ? -1 : 1);
        }
      }
    }
    /**
    Find a valid cursor or leaf node selection starting at the given
    position and searching back if `dir` is negative, and forward if
    positive. When `textOnly` is true, only consider cursor
    selections. Will return null when no valid selection position is
    found.
    */
    static findFrom($pos, dir, textOnly = false) {
      let inner = $pos.parent.inlineContent ? new TextSelection($pos) : findSelectionIn($pos.node(0), $pos.parent, $pos.pos, $pos.index(), dir, textOnly);
      if (inner)
        return inner;
      for (let depth = $pos.depth - 1; depth >= 0; depth--) {
        let found2 = dir < 0 ? findSelectionIn($pos.node(0), $pos.node(depth), $pos.before(depth + 1), $pos.index(depth), dir, textOnly) : findSelectionIn($pos.node(0), $pos.node(depth), $pos.after(depth + 1), $pos.index(depth) + 1, dir, textOnly);
        if (found2)
          return found2;
      }
      return null;
    }
    /**
    Find a valid cursor or leaf node selection near the given
    position. Searches forward first by default, but if `bias` is
    negative, it will search backwards first.
    */
    static near($pos, bias = 1) {
      return this.findFrom($pos, bias) || this.findFrom($pos, -bias) || new AllSelection($pos.node(0));
    }
    /**
    Find the cursor or leaf node selection closest to the start of
    the given document. Will return an
    [`AllSelection`](https://prosemirror.net/docs/ref/#state.AllSelection) if no valid position
    exists.
    */
    static atStart(doc3) {
      return findSelectionIn(doc3, doc3, 0, 0, 1) || new AllSelection(doc3);
    }
    /**
    Find the cursor or leaf node selection closest to the end of the
    given document.
    */
    static atEnd(doc3) {
      return findSelectionIn(doc3, doc3, doc3.content.size, doc3.childCount, -1) || new AllSelection(doc3);
    }
    /**
    Deserialize the JSON representation of a selection. Must be
    implemented for custom classes (as a static class method).
    */
    static fromJSON(doc3, json) {
      if (!json || !json.type)
        throw new RangeError("Invalid input for Selection.fromJSON");
      let cls = classesById[json.type];
      if (!cls)
        throw new RangeError(`No selection type ${json.type} defined`);
      return cls.fromJSON(doc3, json);
    }
    /**
    To be able to deserialize selections from JSON, custom selection
    classes must register themselves with an ID string, so that they
    can be disambiguated. Try to pick something that's unlikely to
    clash with classes from other modules.
    */
    static jsonID(id, selectionClass) {
      if (id in classesById)
        throw new RangeError("Duplicate use of selection JSON ID " + id);
      classesById[id] = selectionClass;
      selectionClass.prototype.jsonID = id;
      return selectionClass;
    }
    /**
    Get a [bookmark](https://prosemirror.net/docs/ref/#state.SelectionBookmark) for this selection,
    which is a value that can be mapped without having access to a
    current document, and later resolved to a real selection for a
    given document again. (This is used mostly by the history to
    track and restore old selections.) The default implementation of
    this method just converts the selection to a text selection and
    returns the bookmark for that.
    */
    getBookmark() {
      return TextSelection.between(this.$anchor, this.$head).getBookmark();
    }
  };
  Selection.prototype.visible = true;
  var SelectionRange = class {
    /**
    Create a range.
    */
    constructor($from, $to) {
      this.$from = $from;
      this.$to = $to;
    }
  };
  var warnedAboutTextSelection = false;
  function checkTextSelection($pos) {
    if (!warnedAboutTextSelection && !$pos.parent.inlineContent) {
      warnedAboutTextSelection = true;
      console["warn"]("TextSelection endpoint not pointing into a node with inline content (" + $pos.parent.type.name + ")");
    }
  }
  var TextSelection = class _TextSelection extends Selection {
    /**
    Construct a text selection between the given points.
    */
    constructor($anchor, $head = $anchor) {
      checkTextSelection($anchor);
      checkTextSelection($head);
      super($anchor, $head);
    }
    /**
    Returns a resolved position if this is a cursor selection (an
    empty text selection), and null otherwise.
    */
    get $cursor() {
      return this.$anchor.pos == this.$head.pos ? this.$head : null;
    }
    map(doc3, mapping) {
      let $head = doc3.resolve(mapping.map(this.head));
      if (!$head.parent.inlineContent)
        return Selection.near($head);
      let $anchor = doc3.resolve(mapping.map(this.anchor));
      return new _TextSelection($anchor.parent.inlineContent ? $anchor : $head, $head);
    }
    replace(tr, content = Slice.empty) {
      super.replace(tr, content);
      if (content == Slice.empty) {
        let marks2 = this.$from.marksAcross(this.$to);
        if (marks2)
          tr.ensureMarks(marks2);
      }
    }
    eq(other) {
      return other instanceof _TextSelection && other.anchor == this.anchor && other.head == this.head;
    }
    getBookmark() {
      return new TextBookmark(this.anchor, this.head);
    }
    toJSON() {
      return { type: "text", anchor: this.anchor, head: this.head };
    }
    /**
    @internal
    */
    static fromJSON(doc3, json) {
      if (typeof json.anchor != "number" || typeof json.head != "number")
        throw new RangeError("Invalid input for TextSelection.fromJSON");
      return new _TextSelection(doc3.resolve(json.anchor), doc3.resolve(json.head));
    }
    /**
    Create a text selection from non-resolved positions.
    */
    static create(doc3, anchor, head = anchor) {
      let $anchor = doc3.resolve(anchor);
      return new this($anchor, head == anchor ? $anchor : doc3.resolve(head));
    }
    /**
    Return a text selection that spans the given positions or, if
    they aren't text positions, find a text selection near them.
    `bias` determines whether the method searches forward (default)
    or backwards (negative number) first. Will fall back to calling
    [`Selection.near`](https://prosemirror.net/docs/ref/#state.Selection^near) when the document
    doesn't contain a valid text position.
    */
    static between($anchor, $head, bias) {
      let dPos = $anchor.pos - $head.pos;
      if (!bias || dPos)
        bias = dPos >= 0 ? 1 : -1;
      if (!$head.parent.inlineContent) {
        let found2 = Selection.findFrom($head, bias, true) || Selection.findFrom($head, -bias, true);
        if (found2)
          $head = found2.$head;
        else
          return Selection.near($head, bias);
      }
      if (!$anchor.parent.inlineContent) {
        if (dPos == 0) {
          $anchor = $head;
        } else {
          $anchor = (Selection.findFrom($anchor, -bias, true) || Selection.findFrom($anchor, bias, true)).$anchor;
          if ($anchor.pos < $head.pos != dPos < 0)
            $anchor = $head;
        }
      }
      return new _TextSelection($anchor, $head);
    }
  };
  Selection.jsonID("text", TextSelection);
  var TextBookmark = class _TextBookmark {
    constructor(anchor, head) {
      this.anchor = anchor;
      this.head = head;
    }
    map(mapping) {
      return new _TextBookmark(mapping.map(this.anchor), mapping.map(this.head));
    }
    resolve(doc3) {
      return TextSelection.between(doc3.resolve(this.anchor), doc3.resolve(this.head));
    }
  };
  var NodeSelection = class _NodeSelection extends Selection {
    /**
    Create a node selection. Does not verify the validity of its
    argument.
    */
    constructor($pos) {
      let node = $pos.nodeAfter;
      let $end = $pos.node(0).resolve($pos.pos + node.nodeSize);
      super($pos, $end);
      this.node = node;
    }
    map(doc3, mapping) {
      let { deleted, pos } = mapping.mapResult(this.anchor);
      let $pos = doc3.resolve(pos);
      if (deleted)
        return Selection.near($pos);
      return new _NodeSelection($pos);
    }
    content() {
      return new Slice(Fragment.from(this.node), 0, 0);
    }
    eq(other) {
      return other instanceof _NodeSelection && other.anchor == this.anchor;
    }
    toJSON() {
      return { type: "node", anchor: this.anchor };
    }
    getBookmark() {
      return new NodeBookmark(this.anchor);
    }
    /**
    @internal
    */
    static fromJSON(doc3, json) {
      if (typeof json.anchor != "number")
        throw new RangeError("Invalid input for NodeSelection.fromJSON");
      return new _NodeSelection(doc3.resolve(json.anchor));
    }
    /**
    Create a node selection from non-resolved positions.
    */
    static create(doc3, from2) {
      return new _NodeSelection(doc3.resolve(from2));
    }
    /**
    Determines whether the given node may be selected as a node
    selection.
    */
    static isSelectable(node) {
      return !node.isText && node.type.spec.selectable !== false;
    }
  };
  NodeSelection.prototype.visible = false;
  Selection.jsonID("node", NodeSelection);
  var NodeBookmark = class _NodeBookmark {
    constructor(anchor) {
      this.anchor = anchor;
    }
    map(mapping) {
      let { deleted, pos } = mapping.mapResult(this.anchor);
      return deleted ? new TextBookmark(pos, pos) : new _NodeBookmark(pos);
    }
    resolve(doc3) {
      let $pos = doc3.resolve(this.anchor), node = $pos.nodeAfter;
      if (node && NodeSelection.isSelectable(node))
        return new NodeSelection($pos);
      return Selection.near($pos);
    }
  };
  var AllSelection = class _AllSelection extends Selection {
    /**
    Create an all-selection over the given document.
    */
    constructor(doc3) {
      super(doc3.resolve(0), doc3.resolve(doc3.content.size));
    }
    replace(tr, content = Slice.empty) {
      if (content == Slice.empty) {
        tr.delete(0, tr.doc.content.size);
        let sel = Selection.atStart(tr.doc);
        if (!sel.eq(tr.selection))
          tr.setSelection(sel);
      } else {
        super.replace(tr, content);
      }
    }
    toJSON() {
      return { type: "all" };
    }
    /**
    @internal
    */
    static fromJSON(doc3) {
      return new _AllSelection(doc3);
    }
    map(doc3) {
      return new _AllSelection(doc3);
    }
    eq(other) {
      return other instanceof _AllSelection;
    }
    getBookmark() {
      return AllBookmark;
    }
  };
  Selection.jsonID("all", AllSelection);
  var AllBookmark = {
    map() {
      return this;
    },
    resolve(doc3) {
      return new AllSelection(doc3);
    }
  };
  function findSelectionIn(doc3, node, pos, index, dir, text = false) {
    if (node.inlineContent)
      return TextSelection.create(doc3, pos);
    for (let i2 = index - (dir > 0 ? 0 : 1); dir > 0 ? i2 < node.childCount : i2 >= 0; i2 += dir) {
      let child = node.child(i2);
      if (!child.isAtom) {
        let inner = findSelectionIn(doc3, child, pos + dir, dir < 0 ? child.childCount : 0, dir, text);
        if (inner)
          return inner;
      } else if (!text && NodeSelection.isSelectable(child)) {
        return NodeSelection.create(doc3, pos - (dir < 0 ? child.nodeSize : 0));
      }
      pos += child.nodeSize * dir;
    }
    return null;
  }
  function selectionToInsertionEnd(tr, startLen, bias) {
    let last = tr.steps.length - 1;
    if (last < startLen)
      return;
    let step = tr.steps[last];
    if (!(step instanceof ReplaceStep || step instanceof ReplaceAroundStep))
      return;
    let map2 = tr.mapping.maps[last], end;
    map2.forEach((_from, _to, _newFrom, newTo) => {
      if (end == null)
        end = newTo;
    });
    tr.setSelection(Selection.near(tr.doc.resolve(end), bias));
  }
  var UPDATED_SEL = 1;
  var UPDATED_MARKS = 2;
  var UPDATED_SCROLL = 4;
  var Transaction = class extends Transform {
    /**
    @internal
    */
    constructor(state) {
      super(state.doc);
      this.curSelectionFor = 0;
      this.updated = 0;
      this.meta = /* @__PURE__ */ Object.create(null);
      this.time = Date.now();
      this.curSelection = state.selection;
      this.storedMarks = state.storedMarks;
    }
    /**
    The transaction's current selection. This defaults to the editor
    selection [mapped](https://prosemirror.net/docs/ref/#state.Selection.map) through the steps in the
    transaction, but can be overwritten with
    [`setSelection`](https://prosemirror.net/docs/ref/#state.Transaction.setSelection).
    */
    get selection() {
      if (this.curSelectionFor < this.steps.length) {
        this.curSelection = this.curSelection.map(this.doc, this.mapping.slice(this.curSelectionFor));
        this.curSelectionFor = this.steps.length;
      }
      return this.curSelection;
    }
    /**
    Update the transaction's current selection. Will determine the
    selection that the editor gets when the transaction is applied.
    */
    setSelection(selection) {
      if (selection.$from.doc != this.doc)
        throw new RangeError("Selection passed to setSelection must point at the current document");
      this.curSelection = selection;
      this.curSelectionFor = this.steps.length;
      this.updated = (this.updated | UPDATED_SEL) & ~UPDATED_MARKS;
      this.storedMarks = null;
      return this;
    }
    /**
    Whether the selection was explicitly updated by this transaction.
    */
    get selectionSet() {
      return (this.updated & UPDATED_SEL) > 0;
    }
    /**
    Set the current stored marks.
    */
    setStoredMarks(marks2) {
      this.storedMarks = marks2;
      this.updated |= UPDATED_MARKS;
      return this;
    }
    /**
    Make sure the current stored marks or, if that is null, the marks
    at the selection, match the given set of marks. Does nothing if
    this is already the case.
    */
    ensureMarks(marks2) {
      if (!Mark.sameSet(this.storedMarks || this.selection.$from.marks(), marks2))
        this.setStoredMarks(marks2);
      return this;
    }
    /**
    Add a mark to the set of stored marks.
    */
    addStoredMark(mark) {
      return this.ensureMarks(mark.addToSet(this.storedMarks || this.selection.$head.marks()));
    }
    /**
    Remove a mark or mark type from the set of stored marks.
    */
    removeStoredMark(mark) {
      return this.ensureMarks(mark.removeFromSet(this.storedMarks || this.selection.$head.marks()));
    }
    /**
    Whether the stored marks were explicitly set for this transaction.
    */
    get storedMarksSet() {
      return (this.updated & UPDATED_MARKS) > 0;
    }
    /**
    @internal
    */
    addStep(step, doc3) {
      super.addStep(step, doc3);
      this.updated = this.updated & ~UPDATED_MARKS;
      this.storedMarks = null;
    }
    /**
    Update the timestamp for the transaction.
    */
    setTime(time) {
      this.time = time;
      return this;
    }
    /**
    Replace the current selection with the given slice.
    */
    replaceSelection(slice2) {
      this.selection.replace(this, slice2);
      return this;
    }
    /**
    Replace the selection with the given node. When `inheritMarks` is
    true and the content is inline, it inherits the marks from the
    place where it is inserted.
    */
    replaceSelectionWith(node, inheritMarks = true) {
      let selection = this.selection;
      if (inheritMarks)
        node = node.mark(this.storedMarks || (selection.empty ? selection.$from.marks() : selection.$from.marksAcross(selection.$to) || Mark.none));
      selection.replaceWith(this, node);
      return this;
    }
    /**
    Delete the selection.
    */
    deleteSelection() {
      this.selection.replace(this);
      return this;
    }
    /**
    Replace the given range, or the selection if no range is given,
    with a text node containing the given string.
    */
    insertText(text, from2, to) {
      let schema2 = this.doc.type.schema;
      if (from2 == null) {
        if (!text)
          return this.deleteSelection();
        return this.replaceSelectionWith(schema2.text(text), true);
      } else {
        if (to == null)
          to = from2;
        if (!text)
          return this.deleteRange(from2, to);
        let marks2 = this.storedMarks;
        if (!marks2) {
          let $from = this.doc.resolve(from2);
          marks2 = to == from2 ? $from.marks() : $from.marksAcross(this.doc.resolve(to));
        }
        this.replaceRangeWith(from2, to, schema2.text(text, marks2));
        if (!this.selection.empty && this.selection.to == from2 + text.length)
          this.setSelection(Selection.near(this.selection.$to));
        return this;
      }
    }
    /**
    Store a metadata property in this transaction, keyed either by
    name or by plugin.
    */
    setMeta(key2, value) {
      this.meta[typeof key2 == "string" ? key2 : key2.key] = value;
      return this;
    }
    /**
    Retrieve a metadata property for a given name or plugin.
    */
    getMeta(key2) {
      return this.meta[typeof key2 == "string" ? key2 : key2.key];
    }
    /**
    Returns true if this transaction doesn't contain any metadata,
    and can thus safely be extended.
    */
    get isGeneric() {
      for (let _ in this.meta)
        return false;
      return true;
    }
    /**
    Indicate that the editor should scroll the selection into view
    when updated to the state produced by this transaction.
    */
    scrollIntoView() {
      this.updated |= UPDATED_SCROLL;
      return this;
    }
    /**
    True when this transaction has had `scrollIntoView` called on it.
    */
    get scrolledIntoView() {
      return (this.updated & UPDATED_SCROLL) > 0;
    }
  };
  function bind(f, self) {
    return !self || !f ? f : f.bind(self);
  }
  var FieldDesc = class {
    constructor(name, desc, self) {
      this.name = name;
      this.init = bind(desc.init, self);
      this.apply = bind(desc.apply, self);
    }
  };
  var baseFields = [
    new FieldDesc("doc", {
      init(config) {
        return config.doc || config.schema.topNodeType.createAndFill();
      },
      apply(tr) {
        return tr.doc;
      }
    }),
    new FieldDesc("selection", {
      init(config, instance) {
        return config.selection || Selection.atStart(instance.doc);
      },
      apply(tr) {
        return tr.selection;
      }
    }),
    new FieldDesc("storedMarks", {
      init(config) {
        return config.storedMarks || null;
      },
      apply(tr, _marks, _old, state) {
        return state.selection.$cursor ? tr.storedMarks : null;
      }
    }),
    new FieldDesc("scrollToSelection", {
      init() {
        return 0;
      },
      apply(tr, prev) {
        return tr.scrolledIntoView ? prev + 1 : prev;
      }
    })
  ];
  var Configuration = class {
    constructor(schema2, plugins) {
      this.schema = schema2;
      this.plugins = [];
      this.pluginsByKey = /* @__PURE__ */ Object.create(null);
      this.fields = baseFields.slice();
      if (plugins)
        plugins.forEach((plugin) => {
          if (this.pluginsByKey[plugin.key])
            throw new RangeError("Adding different instances of a keyed plugin (" + plugin.key + ")");
          this.plugins.push(plugin);
          this.pluginsByKey[plugin.key] = plugin;
          if (plugin.spec.state)
            this.fields.push(new FieldDesc(plugin.key, plugin.spec.state, plugin));
        });
    }
  };
  var EditorState = class _EditorState {
    /**
    @internal
    */
    constructor(config) {
      this.config = config;
    }
    /**
    The schema of the state's document.
    */
    get schema() {
      return this.config.schema;
    }
    /**
    The plugins that are active in this state.
    */
    get plugins() {
      return this.config.plugins;
    }
    /**
    Apply the given transaction to produce a new state.
    */
    apply(tr) {
      return this.applyTransaction(tr).state;
    }
    /**
    @internal
    */
    filterTransaction(tr, ignore = -1) {
      for (let i2 = 0; i2 < this.config.plugins.length; i2++)
        if (i2 != ignore) {
          let plugin = this.config.plugins[i2];
          if (plugin.spec.filterTransaction && !plugin.spec.filterTransaction.call(plugin, tr, this))
            return false;
        }
      return true;
    }
    /**
    Verbose variant of [`apply`](https://prosemirror.net/docs/ref/#state.EditorState.apply) that
    returns the precise transactions that were applied (which might
    be influenced by the [transaction
    hooks](https://prosemirror.net/docs/ref/#state.PluginSpec.filterTransaction) of
    plugins) along with the new state.
    */
    applyTransaction(rootTr) {
      if (!this.filterTransaction(rootTr))
        return { state: this, transactions: [] };
      let trs = [rootTr], newState = this.applyInner(rootTr), seen = null;
      for (; ; ) {
        let haveNew = false;
        for (let i2 = 0; i2 < this.config.plugins.length; i2++) {
          let plugin = this.config.plugins[i2];
          if (plugin.spec.appendTransaction) {
            let n = seen ? seen[i2].n : 0, oldState = seen ? seen[i2].state : this;
            let tr = n < trs.length && plugin.spec.appendTransaction.call(plugin, n ? trs.slice(n) : trs, oldState, newState);
            if (tr && newState.filterTransaction(tr, i2)) {
              tr.setMeta("appendedTransaction", rootTr);
              if (!seen) {
                seen = [];
                for (let j = 0; j < this.config.plugins.length; j++)
                  seen.push(j < i2 ? { state: newState, n: trs.length } : { state: this, n: 0 });
              }
              trs.push(tr);
              newState = newState.applyInner(tr);
              haveNew = true;
            }
            if (seen)
              seen[i2] = { state: newState, n: trs.length };
          }
        }
        if (!haveNew)
          return { state: newState, transactions: trs };
      }
    }
    /**
    @internal
    */
    applyInner(tr) {
      if (!tr.before.eq(this.doc))
        throw new RangeError("Applying a mismatched transaction");
      let newInstance = new _EditorState(this.config), fields = this.config.fields;
      for (let i2 = 0; i2 < fields.length; i2++) {
        let field = fields[i2];
        newInstance[field.name] = field.apply(tr, this[field.name], this, newInstance);
      }
      return newInstance;
    }
    /**
    Accessor that constructs and returns a new [transaction](https://prosemirror.net/docs/ref/#state.Transaction) from this state.
    */
    get tr() {
      return new Transaction(this);
    }
    /**
    Create a new state.
    */
    static create(config) {
      let $config = new Configuration(config.doc ? config.doc.type.schema : config.schema, config.plugins);
      let instance = new _EditorState($config);
      for (let i2 = 0; i2 < $config.fields.length; i2++)
        instance[$config.fields[i2].name] = $config.fields[i2].init(config, instance);
      return instance;
    }
    /**
    Create a new state based on this one, but with an adjusted set
    of active plugins. State fields that exist in both sets of
    plugins are kept unchanged. Those that no longer exist are
    dropped, and those that are new are initialized using their
    [`init`](https://prosemirror.net/docs/ref/#state.StateField.init) method, passing in the new
    configuration object..
    */
    reconfigure(config) {
      let $config = new Configuration(this.schema, config.plugins);
      let fields = $config.fields, instance = new _EditorState($config);
      for (let i2 = 0; i2 < fields.length; i2++) {
        let name = fields[i2].name;
        instance[name] = this.hasOwnProperty(name) ? this[name] : fields[i2].init(config, instance);
      }
      return instance;
    }
    /**
    Serialize this state to JSON. If you want to serialize the state
    of plugins, pass an object mapping property names to use in the
    resulting JSON object to plugin objects. The argument may also be
    a string or number, in which case it is ignored, to support the
    way `JSON.stringify` calls `toString` methods.
    */
    toJSON(pluginFields) {
      let result = { doc: this.doc.toJSON(), selection: this.selection.toJSON() };
      if (this.storedMarks)
        result.storedMarks = this.storedMarks.map((m) => m.toJSON());
      if (pluginFields && typeof pluginFields == "object")
        for (let prop in pluginFields) {
          if (prop == "doc" || prop == "selection")
            throw new RangeError("The JSON fields `doc` and `selection` are reserved");
          let plugin = pluginFields[prop], state = plugin.spec.state;
          if (state && state.toJSON)
            result[prop] = state.toJSON.call(plugin, this[plugin.key]);
        }
      return result;
    }
    /**
    Deserialize a JSON representation of a state. `config` should
    have at least a `schema` field, and should contain array of
    plugins to initialize the state with. `pluginFields` can be used
    to deserialize the state of plugins, by associating plugin
    instances with the property names they use in the JSON object.
    */
    static fromJSON(config, json, pluginFields) {
      if (!json)
        throw new RangeError("Invalid input for EditorState.fromJSON");
      if (!config.schema)
        throw new RangeError("Required config field 'schema' missing");
      let $config = new Configuration(config.schema, config.plugins);
      let instance = new _EditorState($config);
      $config.fields.forEach((field) => {
        if (field.name == "doc") {
          instance.doc = Node.fromJSON(config.schema, json.doc);
        } else if (field.name == "selection") {
          instance.selection = Selection.fromJSON(instance.doc, json.selection);
        } else if (field.name == "storedMarks") {
          if (json.storedMarks)
            instance.storedMarks = json.storedMarks.map(config.schema.markFromJSON);
        } else {
          if (pluginFields)
            for (let prop in pluginFields) {
              let plugin = pluginFields[prop], state = plugin.spec.state;
              if (plugin.key == field.name && state && state.fromJSON && Object.prototype.hasOwnProperty.call(json, prop)) {
                instance[field.name] = state.fromJSON.call(plugin, config, json[prop], instance);
                return;
              }
            }
          instance[field.name] = field.init(config, instance);
        }
      });
      return instance;
    }
  };
  function bindProps(obj, self, target) {
    for (let prop in obj) {
      let val = obj[prop];
      if (val instanceof Function)
        val = val.bind(self);
      else if (prop == "handleDOMEvents")
        val = bindProps(val, self, {});
      target[prop] = val;
    }
    return target;
  }
  var Plugin = class {
    /**
    Create a plugin.
    */
    constructor(spec) {
      this.spec = spec;
      this.props = {};
      if (spec.props)
        bindProps(spec.props, this, this.props);
      this.key = spec.key ? spec.key.key : createKey("plugin");
    }
    /**
    Extract the plugin's state field from an editor state.
    */
    getState(state) {
      return state[this.key];
    }
  };
  var keys = /* @__PURE__ */ Object.create(null);
  function createKey(name) {
    if (name in keys)
      return name + "$" + ++keys[name];
    keys[name] = 0;
    return name + "$";
  }
  var PluginKey = class {
    /**
    Create a plugin key.
    */
    constructor(name = "key") {
      this.key = createKey(name);
    }
    /**
    Get the active plugin with this key, if any, from an editor
    state.
    */
    get(state) {
      return state.config.pluginsByKey[this.key];
    }
    /**
    Get the plugin's state from an editor state.
    */
    getState(state) {
      return state[this.key];
    }
  };

  // node_modules/prosemirror-view/dist/index.js
  var domIndex = function(node) {
    for (var index = 0; ; index++) {
      node = node.previousSibling;
      if (!node)
        return index;
    }
  };
  var parentNode = function(node) {
    let parent = node.assignedSlot || node.parentNode;
    return parent && parent.nodeType == 11 ? parent.host : parent;
  };
  var reusedRange = null;
  var textRange = function(node, from2, to) {
    let range = reusedRange || (reusedRange = document.createRange());
    range.setEnd(node, to == null ? node.nodeValue.length : to);
    range.setStart(node, from2 || 0);
    return range;
  };
  var clearReusedRange = function() {
    reusedRange = null;
  };
  var isEquivalentPosition = function(node, off, targetNode, targetOff) {
    return targetNode && (scanFor(node, off, targetNode, targetOff, -1) || scanFor(node, off, targetNode, targetOff, 1));
  };
  var atomElements = /^(img|br|input|textarea|hr)$/i;
  function scanFor(node, off, targetNode, targetOff, dir) {
    var _a;
    for (; ; ) {
      if (node == targetNode && off == targetOff)
        return true;
      if (off == (dir < 0 ? 0 : nodeSize(node))) {
        let parent = node.parentNode;
        if (!parent || parent.nodeType != 1 || hasBlockDesc(node) || atomElements.test(node.nodeName) || node.contentEditable == "false")
          return false;
        off = domIndex(node) + (dir < 0 ? 0 : 1);
        node = parent;
      } else if (node.nodeType == 1) {
        let child = node.childNodes[off + (dir < 0 ? -1 : 0)];
        if (child.nodeType == 1 && child.contentEditable == "false") {
          if ((_a = child.pmViewDesc) === null || _a === void 0 ? void 0 : _a.ignoreForSelection)
            off += dir;
          else
            return false;
        } else {
          node = child;
          off = dir < 0 ? nodeSize(node) : 0;
        }
      } else {
        return false;
      }
    }
  }
  function nodeSize(node) {
    return node.nodeType == 3 ? node.nodeValue.length : node.childNodes.length;
  }
  function textNodeBefore$1(node, offset) {
    for (; ; ) {
      if (node.nodeType == 3 && offset)
        return node;
      if (node.nodeType == 1 && offset > 0) {
        if (node.contentEditable == "false")
          return null;
        node = node.childNodes[offset - 1];
        offset = nodeSize(node);
      } else if (node.parentNode && !hasBlockDesc(node)) {
        offset = domIndex(node);
        node = node.parentNode;
      } else {
        return null;
      }
    }
  }
  function textNodeAfter$1(node, offset) {
    for (; ; ) {
      if (node.nodeType == 3 && offset < node.nodeValue.length)
        return node;
      if (node.nodeType == 1 && offset < node.childNodes.length) {
        if (node.contentEditable == "false")
          return null;
        node = node.childNodes[offset];
        offset = 0;
      } else if (node.parentNode && !hasBlockDesc(node)) {
        offset = domIndex(node) + 1;
        node = node.parentNode;
      } else {
        return null;
      }
    }
  }
  function isOnEdge(node, offset, parent) {
    for (let atStart = offset == 0, atEnd = offset == nodeSize(node); atStart || atEnd; ) {
      if (node == parent)
        return true;
      let index = domIndex(node);
      node = node.parentNode;
      if (!node)
        return false;
      atStart = atStart && index == 0;
      atEnd = atEnd && index == nodeSize(node);
    }
  }
  function hasBlockDesc(dom) {
    let desc;
    for (let cur = dom; cur; cur = cur.parentNode)
      if (desc = cur.pmViewDesc)
        break;
    return desc && desc.node && desc.node.isBlock && (desc.dom == dom || desc.contentDOM == dom);
  }
  var selectionCollapsed = function(domSel) {
    return domSel.focusNode && isEquivalentPosition(domSel.focusNode, domSel.focusOffset, domSel.anchorNode, domSel.anchorOffset);
  };
  function keyEvent(keyCode, key2) {
    let event = document.createEvent("Event");
    event.initEvent("keydown", true, true);
    event.keyCode = keyCode;
    event.key = event.code = key2;
    return event;
  }
  function deepActiveElement(doc3) {
    let elt = doc3.activeElement;
    while (elt && elt.shadowRoot)
      elt = elt.shadowRoot.activeElement;
    return elt;
  }
  function caretFromPoint(doc3, x, y) {
    if (doc3.caretPositionFromPoint) {
      try {
        let pos = doc3.caretPositionFromPoint(x, y);
        if (pos)
          return { node: pos.offsetNode, offset: Math.min(nodeSize(pos.offsetNode), pos.offset) };
      } catch (_) {
      }
    }
    if (doc3.caretRangeFromPoint) {
      let range = doc3.caretRangeFromPoint(x, y);
      if (range)
        return { node: range.startContainer, offset: Math.min(nodeSize(range.startContainer), range.startOffset) };
    }
  }
  var nav = typeof navigator != "undefined" ? navigator : null;
  var doc2 = typeof document != "undefined" ? document : null;
  var agent = nav && nav.userAgent || "";
  var ie_edge = /Edge\/(\d+)/.exec(agent);
  var ie_upto10 = /MSIE \d/.exec(agent);
  var ie_11up = /Trident\/(?:[7-9]|\d{2,})\..*rv:(\d+)/.exec(agent);
  var ie = !!(ie_upto10 || ie_11up || ie_edge);
  var ie_version = ie_upto10 ? document.documentMode : ie_11up ? +ie_11up[1] : ie_edge ? +ie_edge[1] : 0;
  var gecko = !ie && /gecko\/(\d+)/i.test(agent);
  gecko && +(/Firefox\/(\d+)/.exec(agent) || [0, 0])[1];
  var _chrome = !ie && /Chrome\/(\d+)/.exec(agent);
  var chrome = !!_chrome;
  var chrome_version = _chrome ? +_chrome[1] : 0;
  var safari = !ie && !!nav && /Apple Computer/.test(nav.vendor);
  var ios = safari && (/Mobile\/\w+/.test(agent) || !!nav && nav.maxTouchPoints > 2);
  var mac = ios || (nav ? /Mac/.test(nav.platform) : false);
  var windows = nav ? /Win/.test(nav.platform) : false;
  var android = /Android \d/.test(agent);
  var webkit = !!doc2 && "webkitFontSmoothing" in doc2.documentElement.style;
  var webkit_version = webkit ? +(/\bAppleWebKit\/(\d+)/.exec(navigator.userAgent) || [0, 0])[1] : 0;
  function windowRect(doc3) {
    let vp = doc3.defaultView && doc3.defaultView.visualViewport;
    if (vp)
      return {
        left: 0,
        right: vp.width,
        top: 0,
        bottom: vp.height
      };
    return {
      left: 0,
      right: doc3.documentElement.clientWidth,
      top: 0,
      bottom: doc3.documentElement.clientHeight
    };
  }
  function getSide(value, side) {
    return typeof value == "number" ? value : value[side];
  }
  function clientRect(node) {
    let rect = node.getBoundingClientRect();
    let scaleX = rect.width / node.offsetWidth || 1;
    let scaleY = rect.height / node.offsetHeight || 1;
    return {
      left: rect.left,
      right: rect.left + node.clientWidth * scaleX,
      top: rect.top,
      bottom: rect.top + node.clientHeight * scaleY
    };
  }
  function scrollRectIntoView(view, rect, startDOM) {
    let scrollThreshold = view.someProp("scrollThreshold") || 0, scrollMargin = view.someProp("scrollMargin") || 5;
    let doc3 = view.dom.ownerDocument;
    for (let parent = startDOM || view.dom; ; ) {
      if (!parent)
        break;
      if (parent.nodeType != 1) {
        parent = parentNode(parent);
        continue;
      }
      let elt = parent;
      let atTop = elt == doc3.body;
      let bounding = atTop ? windowRect(doc3) : clientRect(elt);
      let moveX = 0, moveY = 0;
      if (rect.top < bounding.top + getSide(scrollThreshold, "top"))
        moveY = -(bounding.top - rect.top + getSide(scrollMargin, "top"));
      else if (rect.bottom > bounding.bottom - getSide(scrollThreshold, "bottom"))
        moveY = rect.bottom - rect.top > bounding.bottom - bounding.top ? rect.top + getSide(scrollMargin, "top") - bounding.top : rect.bottom - bounding.bottom + getSide(scrollMargin, "bottom");
      if (rect.left < bounding.left + getSide(scrollThreshold, "left"))
        moveX = -(bounding.left - rect.left + getSide(scrollMargin, "left"));
      else if (rect.right > bounding.right - getSide(scrollThreshold, "right"))
        moveX = rect.right - bounding.right + getSide(scrollMargin, "right");
      if (moveX || moveY) {
        if (atTop) {
          doc3.defaultView.scrollBy(moveX, moveY);
        } else {
          let startX = elt.scrollLeft, startY = elt.scrollTop;
          if (moveY)
            elt.scrollTop += moveY;
          if (moveX)
            elt.scrollLeft += moveX;
          let dX = elt.scrollLeft - startX, dY = elt.scrollTop - startY;
          rect = { left: rect.left - dX, top: rect.top - dY, right: rect.right - dX, bottom: rect.bottom - dY };
        }
      }
      let pos = atTop ? "fixed" : getComputedStyle(parent).position;
      if (/^(fixed|sticky)$/.test(pos))
        break;
      parent = pos == "absolute" ? parent.offsetParent : parentNode(parent);
    }
  }
  function storeScrollPos(view) {
    let rect = view.dom.getBoundingClientRect(), startY = Math.max(0, rect.top);
    let refDOM, refTop;
    for (let x = (rect.left + rect.right) / 2, y = startY + 1; y < Math.min(innerHeight, rect.bottom); y += 5) {
      let dom = view.root.elementFromPoint(x, y);
      if (!dom || dom == view.dom || !view.dom.contains(dom))
        continue;
      let localRect = dom.getBoundingClientRect();
      if (localRect.top >= startY - 20) {
        refDOM = dom;
        refTop = localRect.top;
        break;
      }
    }
    return { refDOM, refTop, stack: scrollStack(view.dom) };
  }
  function scrollStack(dom) {
    let stack = [], doc3 = dom.ownerDocument;
    for (let cur = dom; cur; cur = parentNode(cur)) {
      stack.push({ dom: cur, top: cur.scrollTop, left: cur.scrollLeft });
      if (dom == doc3)
        break;
    }
    return stack;
  }
  function resetScrollPos({ refDOM, refTop, stack }) {
    let newRefTop = refDOM ? refDOM.getBoundingClientRect().top : 0;
    restoreScrollStack(stack, newRefTop == 0 ? 0 : newRefTop - refTop);
  }
  function restoreScrollStack(stack, dTop) {
    for (let i2 = 0; i2 < stack.length; i2++) {
      let { dom, top, left } = stack[i2];
      if (dom.scrollTop != top + dTop)
        dom.scrollTop = top + dTop;
      if (dom.scrollLeft != left)
        dom.scrollLeft = left;
    }
  }
  var preventScrollSupported = null;
  function focusPreventScroll(dom) {
    if (dom.setActive)
      return dom.setActive();
    if (preventScrollSupported)
      return dom.focus(preventScrollSupported);
    let stored = scrollStack(dom);
    dom.focus(preventScrollSupported == null ? {
      get preventScroll() {
        preventScrollSupported = { preventScroll: true };
        return true;
      }
    } : void 0);
    if (!preventScrollSupported) {
      preventScrollSupported = false;
      restoreScrollStack(stored, 0);
    }
  }
  function findOffsetInNode(node, coords) {
    let closest, dxClosest = 2e8, coordsClosest, offset = 0;
    let rowBot = coords.top, rowTop = coords.top;
    let firstBelow, coordsBelow;
    for (let child = node.firstChild, childIndex = 0; child; child = child.nextSibling, childIndex++) {
      let rects;
      if (child.nodeType == 1)
        rects = child.getClientRects();
      else if (child.nodeType == 3)
        rects = textRange(child).getClientRects();
      else
        continue;
      for (let i2 = 0; i2 < rects.length; i2++) {
        let rect = rects[i2];
        if (rect.top <= rowBot && rect.bottom >= rowTop) {
          rowBot = Math.max(rect.bottom, rowBot);
          rowTop = Math.min(rect.top, rowTop);
          let dx = rect.left > coords.left ? rect.left - coords.left : rect.right < coords.left ? coords.left - rect.right : 0;
          if (dx < dxClosest) {
            closest = child;
            dxClosest = dx;
            coordsClosest = dx && closest.nodeType == 3 ? {
              left: rect.right < coords.left ? rect.right : rect.left,
              top: coords.top
            } : coords;
            if (child.nodeType == 1 && dx)
              offset = childIndex + (coords.left >= (rect.left + rect.right) / 2 ? 1 : 0);
            continue;
          }
        } else if (rect.top > coords.top && !firstBelow && rect.left <= coords.left && rect.right >= coords.left) {
          firstBelow = child;
          coordsBelow = { left: Math.max(rect.left, Math.min(rect.right, coords.left)), top: rect.top };
        }
        if (!closest && (coords.left >= rect.right && coords.top >= rect.top || coords.left >= rect.left && coords.top >= rect.bottom))
          offset = childIndex + 1;
      }
    }
    if (!closest && firstBelow) {
      closest = firstBelow;
      coordsClosest = coordsBelow;
      dxClosest = 0;
    }
    if (closest && closest.nodeType == 3)
      return findOffsetInText(closest, coordsClosest);
    if (!closest || dxClosest && closest.nodeType == 1)
      return { node, offset };
    return findOffsetInNode(closest, coordsClosest);
  }
  function findOffsetInText(node, coords) {
    let len = node.nodeValue.length;
    let range = document.createRange(), result;
    for (let i2 = 0; i2 < len; i2++) {
      range.setEnd(node, i2 + 1);
      range.setStart(node, i2);
      let rect = singleRect(range, 1);
      if (rect.top == rect.bottom)
        continue;
      if (inRect(coords, rect)) {
        result = { node, offset: i2 + (coords.left >= (rect.left + rect.right) / 2 ? 1 : 0) };
        break;
      }
    }
    range.detach();
    return result || { node, offset: 0 };
  }
  function inRect(coords, rect) {
    return coords.left >= rect.left - 1 && coords.left <= rect.right + 1 && coords.top >= rect.top - 1 && coords.top <= rect.bottom + 1;
  }
  function targetKludge(dom, coords) {
    let parent = dom.parentNode;
    if (parent && /^li$/i.test(parent.nodeName) && coords.left < dom.getBoundingClientRect().left)
      return parent;
    return dom;
  }
  function posFromElement(view, elt, coords) {
    let { node, offset } = findOffsetInNode(elt, coords), bias = -1;
    if (node.nodeType == 1 && !node.firstChild) {
      let rect = node.getBoundingClientRect();
      bias = rect.left != rect.right && coords.left > (rect.left + rect.right) / 2 ? 1 : -1;
    }
    return view.docView.posFromDOM(node, offset, bias);
  }
  function posFromCaret(view, node, offset, coords) {
    let outsideBlock = -1;
    for (let cur = node, sawBlock = false; ; ) {
      if (cur == view.dom)
        break;
      let desc = view.docView.nearestDesc(cur, true), rect;
      if (!desc)
        return null;
      if (desc.dom.nodeType == 1 && (desc.node.isBlock && desc.parent || !desc.contentDOM) && // Ignore elements with zero-size bounding rectangles
      ((rect = desc.dom.getBoundingClientRect()).width || rect.height)) {
        if (desc.node.isBlock && desc.parent && !/^T(R|BODY|HEAD|FOOT)$/.test(desc.dom.nodeName)) {
          if (!sawBlock && rect.left > coords.left || rect.top > coords.top)
            outsideBlock = desc.posBefore;
          else if (!sawBlock && rect.right < coords.left || rect.bottom < coords.top)
            outsideBlock = desc.posAfter;
          sawBlock = true;
        }
        if (!desc.contentDOM && outsideBlock < 0 && !desc.node.isText) {
          let before = desc.node.isBlock ? coords.top < (rect.top + rect.bottom) / 2 : coords.left < (rect.left + rect.right) / 2;
          return before ? desc.posBefore : desc.posAfter;
        }
      }
      cur = desc.dom.parentNode;
    }
    return outsideBlock > -1 ? outsideBlock : view.docView.posFromDOM(node, offset, -1);
  }
  function elementFromPoint(element, coords, box) {
    let len = element.childNodes.length;
    if (len && box.top < box.bottom) {
      for (let startI = Math.max(0, Math.min(len - 1, Math.floor(len * (coords.top - box.top) / (box.bottom - box.top)) - 2)), i2 = startI; ; ) {
        let child = element.childNodes[i2];
        if (child.nodeType == 1) {
          let rects = child.getClientRects();
          for (let j = 0; j < rects.length; j++) {
            let rect = rects[j];
            if (inRect(coords, rect))
              return elementFromPoint(child, coords, rect);
          }
        }
        if ((i2 = (i2 + 1) % len) == startI)
          break;
      }
    }
    return element;
  }
  function posAtCoords(view, coords) {
    let doc3 = view.dom.ownerDocument, node, offset = 0;
    let caret = caretFromPoint(doc3, coords.left, coords.top);
    if (caret)
      ({ node, offset } = caret);
    let elt = (view.root.elementFromPoint ? view.root : doc3).elementFromPoint(coords.left, coords.top);
    let pos;
    if (!elt || !view.dom.contains(elt.nodeType != 1 ? elt.parentNode : elt)) {
      let box = view.dom.getBoundingClientRect();
      if (!inRect(coords, box))
        return null;
      elt = elementFromPoint(view.dom, coords, box);
      if (!elt)
        return null;
    }
    if (safari) {
      for (let p = elt; node && p; p = parentNode(p))
        if (p.draggable)
          node = void 0;
    }
    elt = targetKludge(elt, coords);
    if (node) {
      if (gecko && node.nodeType == 1) {
        offset = Math.min(offset, node.childNodes.length);
        if (offset < node.childNodes.length) {
          let next = node.childNodes[offset], box;
          if (next.nodeName == "IMG" && (box = next.getBoundingClientRect()).right <= coords.left && box.bottom > coords.top)
            offset++;
        }
      }
      let prev;
      if (webkit && offset && node.nodeType == 1 && (prev = node.childNodes[offset - 1]).nodeType == 1 && prev.contentEditable == "false" && prev.getBoundingClientRect().top >= coords.top)
        offset--;
      if (node == view.dom && offset == node.childNodes.length - 1 && node.lastChild.nodeType == 1 && coords.top > node.lastChild.getBoundingClientRect().bottom)
        pos = view.state.doc.content.size;
      else if (offset == 0 || node.nodeType != 1 || node.childNodes[offset - 1].nodeName != "BR")
        pos = posFromCaret(view, node, offset, coords);
    }
    if (pos == null)
      pos = posFromElement(view, elt, coords);
    let desc = view.docView.nearestDesc(elt, true);
    return { pos, inside: desc ? desc.posAtStart - desc.border : -1 };
  }
  function nonZero(rect) {
    return rect.top < rect.bottom || rect.left < rect.right;
  }
  function singleRect(target, bias) {
    let rects = target.getClientRects();
    if (rects.length) {
      let first = rects[bias < 0 ? 0 : rects.length - 1];
      if (nonZero(first))
        return first;
    }
    return Array.prototype.find.call(rects, nonZero) || target.getBoundingClientRect();
  }
  var BIDI = /[\u0590-\u05f4\u0600-\u06ff\u0700-\u08ac]/;
  function coordsAtPos(view, pos, side) {
    let { node, offset, atom } = view.docView.domFromPos(pos, side < 0 ? -1 : 1);
    let supportEmptyRange = webkit || gecko;
    if (node.nodeType == 3) {
      if (supportEmptyRange && (BIDI.test(node.nodeValue) || (side < 0 ? !offset : offset == node.nodeValue.length))) {
        let rect = singleRect(textRange(node, offset, offset), side);
        if (gecko && offset && /\s/.test(node.nodeValue[offset - 1]) && offset < node.nodeValue.length) {
          let rectBefore = singleRect(textRange(node, offset - 1, offset - 1), -1);
          if (rectBefore.top == rect.top) {
            let rectAfter = singleRect(textRange(node, offset, offset + 1), -1);
            if (rectAfter.top != rect.top)
              return flattenV(rectAfter, rectAfter.left < rectBefore.left);
          }
        }
        return rect;
      } else {
        let from2 = offset, to = offset, takeSide = side < 0 ? 1 : -1;
        if (side < 0 && !offset) {
          to++;
          takeSide = -1;
        } else if (side >= 0 && offset == node.nodeValue.length) {
          from2--;
          takeSide = 1;
        } else if (side < 0) {
          from2--;
        } else {
          to++;
        }
        return flattenV(singleRect(textRange(node, from2, to), takeSide), takeSide < 0);
      }
    }
    let $dom = view.state.doc.resolve(pos - (atom || 0));
    if (!$dom.parent.inlineContent) {
      if (atom == null && offset && (side < 0 || offset == nodeSize(node))) {
        let before = node.childNodes[offset - 1];
        if (before.nodeType == 1)
          return flattenH(before.getBoundingClientRect(), false);
      }
      if (atom == null && offset < nodeSize(node)) {
        let after = node.childNodes[offset];
        if (after.nodeType == 1)
          return flattenH(after.getBoundingClientRect(), true);
      }
      return flattenH(node.getBoundingClientRect(), side >= 0);
    }
    if (atom == null && offset && (side < 0 || offset == nodeSize(node))) {
      let before = node.childNodes[offset - 1];
      let target = before.nodeType == 3 ? textRange(before, nodeSize(before) - (supportEmptyRange ? 0 : 1)) : before.nodeType == 1 && (before.nodeName != "BR" || !before.nextSibling) ? before : null;
      if (target)
        return flattenV(singleRect(target, 1), false);
    }
    if (atom == null && offset < nodeSize(node)) {
      let after = node.childNodes[offset];
      while (after.pmViewDesc && after.pmViewDesc.ignoreForCoords)
        after = after.nextSibling;
      let target = !after ? null : after.nodeType == 3 ? textRange(after, 0, supportEmptyRange ? 0 : 1) : after.nodeType == 1 ? after : null;
      if (target)
        return flattenV(singleRect(target, -1), true);
    }
    return flattenV(singleRect(node.nodeType == 3 ? textRange(node) : node, -side), side >= 0);
  }
  function flattenV(rect, left) {
    if (rect.width == 0)
      return rect;
    let x = left ? rect.left : rect.right;
    return { top: rect.top, bottom: rect.bottom, left: x, right: x };
  }
  function flattenH(rect, top) {
    if (rect.height == 0)
      return rect;
    let y = top ? rect.top : rect.bottom;
    return { top: y, bottom: y, left: rect.left, right: rect.right };
  }
  function withFlushedState(view, state, f) {
    let viewState = view.state, active = view.root.activeElement;
    if (viewState != state)
      view.updateState(state);
    if (active != view.dom)
      view.focus();
    try {
      return f();
    } finally {
      if (viewState != state)
        view.updateState(viewState);
      if (active != view.dom && active)
        active.focus();
    }
  }
  function endOfTextblockVertical(view, state, dir) {
    let sel = state.selection;
    let $pos = dir == "up" ? sel.$from : sel.$to;
    return withFlushedState(view, state, () => {
      let { node: dom } = view.docView.domFromPos($pos.pos, dir == "up" ? -1 : 1);
      for (; ; ) {
        let nearest = view.docView.nearestDesc(dom, true);
        if (!nearest)
          break;
        if (nearest.node.isBlock) {
          dom = nearest.contentDOM || nearest.dom;
          break;
        }
        dom = nearest.dom.parentNode;
      }
      let coords = coordsAtPos(view, $pos.pos, 1);
      for (let child = dom.firstChild; child; child = child.nextSibling) {
        let boxes;
        if (child.nodeType == 1)
          boxes = child.getClientRects();
        else if (child.nodeType == 3)
          boxes = textRange(child, 0, child.nodeValue.length).getClientRects();
        else
          continue;
        for (let i2 = 0; i2 < boxes.length; i2++) {
          let box = boxes[i2];
          if (box.bottom > box.top + 1 && (dir == "up" ? coords.top - box.top > (box.bottom - coords.top) * 2 : box.bottom - coords.bottom > (coords.bottom - box.top) * 2))
            return false;
        }
      }
      return true;
    });
  }
  var maybeRTL = /[\u0590-\u08ac]/;
  function endOfTextblockHorizontal(view, state, dir) {
    let { $head } = state.selection;
    if (!$head.parent.isTextblock)
      return false;
    let offset = $head.parentOffset, atStart = !offset, atEnd = offset == $head.parent.content.size;
    let sel = view.domSelection();
    if (!sel)
      return $head.pos == $head.start() || $head.pos == $head.end();
    if (!maybeRTL.test($head.parent.textContent) || !sel.modify)
      return dir == "left" || dir == "backward" ? atStart : atEnd;
    return withFlushedState(view, state, () => {
      let { focusNode: oldNode, focusOffset: oldOff, anchorNode, anchorOffset } = view.domSelectionRange();
      let oldBidiLevel = sel.caretBidiLevel;
      sel.modify("move", dir, "character");
      let parentDOM = $head.depth ? view.docView.domAfterPos($head.before()) : view.dom;
      let { focusNode: newNode, focusOffset: newOff } = view.domSelectionRange();
      let result = newNode && !parentDOM.contains(newNode.nodeType == 1 ? newNode : newNode.parentNode) || oldNode == newNode && oldOff == newOff;
      try {
        sel.collapse(anchorNode, anchorOffset);
        if (oldNode && (oldNode != anchorNode || oldOff != anchorOffset) && sel.extend)
          sel.extend(oldNode, oldOff);
      } catch (_) {
      }
      if (oldBidiLevel != null)
        sel.caretBidiLevel = oldBidiLevel;
      return result;
    });
  }
  var cachedState = null;
  var cachedDir = null;
  var cachedResult = false;
  function endOfTextblock(view, state, dir) {
    if (cachedState == state && cachedDir == dir)
      return cachedResult;
    cachedState = state;
    cachedDir = dir;
    return cachedResult = dir == "up" || dir == "down" ? endOfTextblockVertical(view, state, dir) : endOfTextblockHorizontal(view, state, dir);
  }
  var NOT_DIRTY = 0;
  var CHILD_DIRTY = 1;
  var CONTENT_DIRTY = 2;
  var NODE_DIRTY = 3;
  var ViewDesc = class {
    constructor(parent, children, dom, contentDOM) {
      this.parent = parent;
      this.children = children;
      this.dom = dom;
      this.contentDOM = contentDOM;
      this.dirty = NOT_DIRTY;
      dom.pmViewDesc = this;
    }
    // Used to check whether a given description corresponds to a
    // widget/mark/node.
    matchesWidget(widget) {
      return false;
    }
    matchesMark(mark) {
      return false;
    }
    matchesNode(node, outerDeco, innerDeco) {
      return false;
    }
    matchesHack(nodeName) {
      return false;
    }
    // When parsing in-editor content (in domchange.js), we allow
    // descriptions to determine the parse rules that should be used to
    // parse them.
    parseRule() {
      return null;
    }
    // Used by the editor's event handler to ignore events that come
    // from certain descs.
    stopEvent(event) {
      return false;
    }
    // The size of the content represented by this desc.
    get size() {
      let size = 0;
      for (let i2 = 0; i2 < this.children.length; i2++)
        size += this.children[i2].size;
      return size;
    }
    // For block nodes, this represents the space taken up by their
    // start/end tokens.
    get border() {
      return 0;
    }
    destroy() {
      this.parent = void 0;
      if (this.dom.pmViewDesc == this)
        this.dom.pmViewDesc = void 0;
      for (let i2 = 0; i2 < this.children.length; i2++)
        this.children[i2].destroy();
    }
    posBeforeChild(child) {
      for (let i2 = 0, pos = this.posAtStart; ; i2++) {
        let cur = this.children[i2];
        if (cur == child)
          return pos;
        pos += cur.size;
      }
    }
    get posBefore() {
      return this.parent.posBeforeChild(this);
    }
    get posAtStart() {
      return this.parent ? this.parent.posBeforeChild(this) + this.border : 0;
    }
    get posAfter() {
      return this.posBefore + this.size;
    }
    get posAtEnd() {
      return this.posAtStart + this.size - 2 * this.border;
    }
    localPosFromDOM(dom, offset, bias) {
      if (this.contentDOM && this.contentDOM.contains(dom.nodeType == 1 ? dom : dom.parentNode)) {
        if (bias < 0) {
          let domBefore, desc;
          if (dom == this.contentDOM) {
            domBefore = dom.childNodes[offset - 1];
          } else {
            while (dom.parentNode != this.contentDOM)
              dom = dom.parentNode;
            domBefore = dom.previousSibling;
          }
          while (domBefore && !((desc = domBefore.pmViewDesc) && desc.parent == this))
            domBefore = domBefore.previousSibling;
          return domBefore ? this.posBeforeChild(desc) + desc.size : this.posAtStart;
        } else {
          let domAfter, desc;
          if (dom == this.contentDOM) {
            domAfter = dom.childNodes[offset];
          } else {
            while (dom.parentNode != this.contentDOM)
              dom = dom.parentNode;
            domAfter = dom.nextSibling;
          }
          while (domAfter && !((desc = domAfter.pmViewDesc) && desc.parent == this))
            domAfter = domAfter.nextSibling;
          return domAfter ? this.posBeforeChild(desc) : this.posAtEnd;
        }
      }
      let atEnd;
      if (dom == this.dom && this.contentDOM) {
        atEnd = offset > domIndex(this.contentDOM);
      } else if (this.contentDOM && this.contentDOM != this.dom && this.dom.contains(this.contentDOM)) {
        atEnd = dom.compareDocumentPosition(this.contentDOM) & 2;
      } else if (this.dom.firstChild) {
        if (offset == 0)
          for (let search = dom; ; search = search.parentNode) {
            if (search == this.dom) {
              atEnd = false;
              break;
            }
            if (search.previousSibling)
              break;
          }
        if (atEnd == null && offset == dom.childNodes.length)
          for (let search = dom; ; search = search.parentNode) {
            if (search == this.dom) {
              atEnd = true;
              break;
            }
            if (search.nextSibling)
              break;
          }
      }
      return (atEnd == null ? bias > 0 : atEnd) ? this.posAtEnd : this.posAtStart;
    }
    nearestDesc(dom, onlyNodes = false) {
      for (let first = true, cur = dom; cur; cur = cur.parentNode) {
        let desc = this.getDesc(cur), nodeDOM;
        if (desc && (!onlyNodes || desc.node)) {
          if (first && (nodeDOM = desc.nodeDOM) && !(nodeDOM.nodeType == 1 ? nodeDOM.contains(dom.nodeType == 1 ? dom : dom.parentNode) : nodeDOM == dom))
            first = false;
          else
            return desc;
        }
      }
    }
    getDesc(dom) {
      let desc = dom.pmViewDesc;
      for (let cur = desc; cur; cur = cur.parent)
        if (cur == this)
          return desc;
    }
    posFromDOM(dom, offset, bias) {
      for (let scan = dom; scan; scan = scan.parentNode) {
        let desc = this.getDesc(scan);
        if (desc)
          return desc.localPosFromDOM(dom, offset, bias);
      }
      return -1;
    }
    // Find the desc for the node after the given pos, if any. (When a
    // parent node overrode rendering, there might not be one.)
    descAt(pos) {
      for (let i2 = 0, offset = 0; i2 < this.children.length; i2++) {
        let child = this.children[i2], end = offset + child.size;
        if (offset == pos && end != offset) {
          while (!child.border && child.children.length) {
            for (let i3 = 0; i3 < child.children.length; i3++) {
              let inner = child.children[i3];
              if (inner.size) {
                child = inner;
                break;
              }
            }
          }
          return child;
        }
        if (pos < end)
          return child.descAt(pos - offset - child.border);
        offset = end;
      }
    }
    domFromPos(pos, side) {
      if (!this.contentDOM)
        return { node: this.dom, offset: 0, atom: pos + 1 };
      let i2 = 0, offset = 0;
      for (let curPos = 0; i2 < this.children.length; i2++) {
        let child = this.children[i2], end = curPos + child.size;
        if (end > pos || child instanceof TrailingHackViewDesc) {
          offset = pos - curPos;
          break;
        }
        curPos = end;
      }
      if (offset)
        return this.children[i2].domFromPos(offset - this.children[i2].border, side);
      for (let prev; i2 && !(prev = this.children[i2 - 1]).size && prev instanceof WidgetViewDesc && prev.side >= 0; i2--) {
      }
      if (side <= 0) {
        let prev, enter = true;
        for (; ; i2--, enter = false) {
          prev = i2 ? this.children[i2 - 1] : null;
          if (!prev || prev.dom.parentNode == this.contentDOM)
            break;
        }
        if (prev && side && enter && !prev.border && !prev.domAtom)
          return prev.domFromPos(prev.size, side);
        return { node: this.contentDOM, offset: prev ? domIndex(prev.dom) + 1 : 0 };
      } else {
        let next, enter = true;
        for (; ; i2++, enter = false) {
          next = i2 < this.children.length ? this.children[i2] : null;
          if (!next || next.dom.parentNode == this.contentDOM)
            break;
        }
        if (next && enter && !next.border && !next.domAtom)
          return next.domFromPos(0, side);
        return { node: this.contentDOM, offset: next ? domIndex(next.dom) : this.contentDOM.childNodes.length };
      }
    }
    // Used to find a DOM range in a single parent for a given changed
    // range.
    parseRange(from2, to, base2 = 0) {
      if (this.children.length == 0)
        return { node: this.contentDOM, from: from2, to, fromOffset: 0, toOffset: this.contentDOM.childNodes.length };
      let fromOffset = -1, toOffset = -1;
      for (let offset = base2, i2 = 0; ; i2++) {
        let child = this.children[i2], end = offset + child.size;
        if (fromOffset == -1 && from2 <= end) {
          let childBase = offset + child.border;
          if (from2 >= childBase && to <= end - child.border && child.node && child.contentDOM && this.contentDOM.contains(child.contentDOM))
            return child.parseRange(from2, to, childBase);
          from2 = offset;
          for (let j = i2; j > 0; j--) {
            let prev = this.children[j - 1];
            if (prev.size && prev.dom.parentNode == this.contentDOM && !prev.emptyChildAt(1)) {
              fromOffset = domIndex(prev.dom) + 1;
              break;
            }
            from2 -= prev.size;
          }
          if (fromOffset == -1)
            fromOffset = 0;
        }
        if (fromOffset > -1 && (end > to || i2 == this.children.length - 1)) {
          to = end;
          for (let j = i2 + 1; j < this.children.length; j++) {
            let next = this.children[j];
            if (next.size && next.dom.parentNode == this.contentDOM && !next.emptyChildAt(-1)) {
              toOffset = domIndex(next.dom);
              break;
            }
            to += next.size;
          }
          if (toOffset == -1)
            toOffset = this.contentDOM.childNodes.length;
          break;
        }
        offset = end;
      }
      return { node: this.contentDOM, from: from2, to, fromOffset, toOffset };
    }
    emptyChildAt(side) {
      if (this.border || !this.contentDOM || !this.children.length)
        return false;
      let child = this.children[side < 0 ? 0 : this.children.length - 1];
      return child.size == 0 || child.emptyChildAt(side);
    }
    domAfterPos(pos) {
      let { node, offset } = this.domFromPos(pos, 0);
      if (node.nodeType != 1 || offset == node.childNodes.length)
        throw new RangeError("No node after pos " + pos);
      return node.childNodes[offset];
    }
    // View descs are responsible for setting any selection that falls
    // entirely inside of them, so that custom implementations can do
    // custom things with the selection. Note that this falls apart when
    // a selection starts in such a node and ends in another, in which
    // case we just use whatever domFromPos produces as a best effort.
    setSelection(anchor, head, view, force = false) {
      let from2 = Math.min(anchor, head), to = Math.max(anchor, head);
      for (let i2 = 0, offset = 0; i2 < this.children.length; i2++) {
        let child = this.children[i2], end = offset + child.size;
        if (from2 > offset && to < end)
          return child.setSelection(anchor - offset - child.border, head - offset - child.border, view, force);
        offset = end;
      }
      let anchorDOM = this.domFromPos(anchor, anchor ? -1 : 1);
      let headDOM = head == anchor ? anchorDOM : this.domFromPos(head, head ? -1 : 1);
      let domSel = view.root.getSelection();
      let selRange = view.domSelectionRange();
      let brKludge = false;
      if ((gecko || safari) && anchor == head) {
        let { node, offset } = anchorDOM;
        if (node.nodeType == 3) {
          brKludge = !!(offset && node.nodeValue[offset - 1] == "\n");
          if (brKludge && offset == node.nodeValue.length) {
            for (let scan = node, after; scan; scan = scan.parentNode) {
              if (after = scan.nextSibling) {
                if (after.nodeName == "BR")
                  anchorDOM = headDOM = { node: after.parentNode, offset: domIndex(after) + 1 };
                break;
              }
              let desc = scan.pmViewDesc;
              if (desc && desc.node && desc.node.isBlock)
                break;
            }
          }
        } else {
          let prev = node.childNodes[offset - 1];
          brKludge = prev && (prev.nodeName == "BR" || prev.contentEditable == "false");
        }
      }
      if (gecko && selRange.focusNode && selRange.focusNode != headDOM.node && selRange.focusNode.nodeType == 1) {
        let after = selRange.focusNode.childNodes[selRange.focusOffset];
        if (after && after.contentEditable == "false")
          force = true;
      }
      if (!(force || brKludge && safari) && isEquivalentPosition(anchorDOM.node, anchorDOM.offset, selRange.anchorNode, selRange.anchorOffset) && isEquivalentPosition(headDOM.node, headDOM.offset, selRange.focusNode, selRange.focusOffset))
        return;
      let domSelExtended = false;
      if ((domSel.extend || anchor == head) && !(brKludge && gecko)) {
        domSel.collapse(anchorDOM.node, anchorDOM.offset);
        try {
          if (anchor != head)
            domSel.extend(headDOM.node, headDOM.offset);
          domSelExtended = true;
        } catch (_) {
        }
      }
      if (!domSelExtended) {
        if (anchor > head) {
          let tmp = anchorDOM;
          anchorDOM = headDOM;
          headDOM = tmp;
        }
        let range = document.createRange();
        range.setEnd(headDOM.node, headDOM.offset);
        range.setStart(anchorDOM.node, anchorDOM.offset);
        domSel.removeAllRanges();
        domSel.addRange(range);
      }
    }
    ignoreMutation(mutation) {
      return !this.contentDOM && mutation.type != "selection";
    }
    get contentLost() {
      return this.contentDOM && this.contentDOM != this.dom && !this.dom.contains(this.contentDOM);
    }
    // Remove a subtree of the element tree that has been touched
    // by a DOM change, so that the next update will redraw it.
    markDirty(from2, to) {
      for (let offset = 0, i2 = 0; i2 < this.children.length; i2++) {
        let child = this.children[i2], end = offset + child.size;
        if (offset == end ? from2 <= end && to >= offset : from2 < end && to > offset) {
          let startInside = offset + child.border, endInside = end - child.border;
          if (from2 >= startInside && to <= endInside) {
            this.dirty = from2 == offset || to == end ? CONTENT_DIRTY : CHILD_DIRTY;
            if (from2 == startInside && to == endInside && (child.contentLost || child.dom.parentNode != this.contentDOM))
              child.dirty = NODE_DIRTY;
            else
              child.markDirty(from2 - startInside, to - startInside);
            return;
          } else {
            child.dirty = child.dom == child.contentDOM && child.dom.parentNode == this.contentDOM && !child.children.length ? CONTENT_DIRTY : NODE_DIRTY;
          }
        }
        offset = end;
      }
      this.dirty = CONTENT_DIRTY;
    }
    markParentsDirty() {
      let level = 1;
      for (let node = this.parent; node; node = node.parent, level++) {
        let dirty = level == 1 ? CONTENT_DIRTY : CHILD_DIRTY;
        if (node.dirty < dirty)
          node.dirty = dirty;
      }
    }
    get domAtom() {
      return false;
    }
    get ignoreForCoords() {
      return false;
    }
    get ignoreForSelection() {
      return false;
    }
    isText(text) {
      return false;
    }
  };
  var WidgetViewDesc = class extends ViewDesc {
    constructor(parent, widget, view, pos) {
      let self, dom = widget.type.toDOM;
      if (typeof dom == "function")
        dom = dom(view, () => {
          if (!self)
            return pos;
          if (self.parent)
            return self.parent.posBeforeChild(self);
        });
      if (!widget.type.spec.raw) {
        if (dom.nodeType != 1) {
          let wrap2 = document.createElement("span");
          wrap2.appendChild(dom);
          dom = wrap2;
        }
        dom.contentEditable = "false";
        dom.classList.add("ProseMirror-widget");
      }
      super(parent, [], dom, null);
      this.widget = widget;
      this.widget = widget;
      self = this;
    }
    matchesWidget(widget) {
      return this.dirty == NOT_DIRTY && widget.type.eq(this.widget.type);
    }
    parseRule() {
      return { ignore: true };
    }
    stopEvent(event) {
      let stop = this.widget.spec.stopEvent;
      return stop ? stop(event) : false;
    }
    ignoreMutation(mutation) {
      return mutation.type != "selection" || this.widget.spec.ignoreSelection;
    }
    destroy() {
      this.widget.type.destroy(this.dom);
      super.destroy();
    }
    get domAtom() {
      return true;
    }
    get ignoreForSelection() {
      return !!this.widget.type.spec.relaxedSide;
    }
    get side() {
      return this.widget.type.side;
    }
  };
  var CompositionViewDesc = class extends ViewDesc {
    constructor(parent, dom, textDOM, text) {
      super(parent, [], dom, null);
      this.textDOM = textDOM;
      this.text = text;
    }
    get size() {
      return this.text.length;
    }
    localPosFromDOM(dom, offset) {
      if (dom != this.textDOM)
        return this.posAtStart + (offset ? this.size : 0);
      return this.posAtStart + offset;
    }
    domFromPos(pos) {
      return { node: this.textDOM, offset: pos };
    }
    ignoreMutation(mut) {
      return mut.type === "characterData" && mut.target.nodeValue == mut.oldValue;
    }
  };
  var MarkViewDesc = class _MarkViewDesc extends ViewDesc {
    constructor(parent, mark, dom, contentDOM, spec) {
      super(parent, [], dom, contentDOM);
      this.mark = mark;
      this.spec = spec;
    }
    static create(parent, mark, inline, view) {
      let custom = view.nodeViews[mark.type.name];
      let spec = custom && custom(mark, view, inline);
      if (!spec || !spec.dom)
        spec = DOMSerializer.renderSpec(document, mark.type.spec.toDOM(mark, inline), null, mark.attrs);
      return new _MarkViewDesc(parent, mark, spec.dom, spec.contentDOM || spec.dom, spec);
    }
    parseRule() {
      if (this.dirty & NODE_DIRTY || this.mark.type.spec.reparseInView)
        return null;
      return { mark: this.mark.type.name, attrs: this.mark.attrs, contentElement: this.contentDOM };
    }
    matchesMark(mark) {
      return this.dirty != NODE_DIRTY && this.mark.eq(mark);
    }
    markDirty(from2, to) {
      super.markDirty(from2, to);
      if (this.dirty != NOT_DIRTY) {
        let parent = this.parent;
        while (!parent.node)
          parent = parent.parent;
        if (parent.dirty < this.dirty)
          parent.dirty = this.dirty;
        this.dirty = NOT_DIRTY;
      }
    }
    slice(from2, to, view) {
      let copy2 = _MarkViewDesc.create(this.parent, this.mark, true, view);
      let nodes2 = this.children, size = this.size;
      if (to < size)
        nodes2 = replaceNodes(nodes2, to, size, view);
      if (from2 > 0)
        nodes2 = replaceNodes(nodes2, 0, from2, view);
      for (let i2 = 0; i2 < nodes2.length; i2++)
        nodes2[i2].parent = copy2;
      copy2.children = nodes2;
      return copy2;
    }
    ignoreMutation(mutation) {
      return this.spec.ignoreMutation ? this.spec.ignoreMutation(mutation) : super.ignoreMutation(mutation);
    }
    destroy() {
      if (this.spec.destroy)
        this.spec.destroy();
      super.destroy();
    }
  };
  var NodeViewDesc = class _NodeViewDesc extends ViewDesc {
    constructor(parent, node, outerDeco, innerDeco, dom, contentDOM, nodeDOM, view, pos) {
      super(parent, [], dom, contentDOM);
      this.node = node;
      this.outerDeco = outerDeco;
      this.innerDeco = innerDeco;
      this.nodeDOM = nodeDOM;
    }
    // By default, a node is rendered using the `toDOM` method from the
    // node type spec. But client code can use the `nodeViews` spec to
    // supply a custom node view, which can influence various aspects of
    // the way the node works.
    //
    // (Using subclassing for this was intentionally decided against,
    // since it'd require exposing a whole slew of finicky
    // implementation details to the user code that they probably will
    // never need.)
    static create(parent, node, outerDeco, innerDeco, view, pos) {
      let custom = view.nodeViews[node.type.name], descObj;
      let spec = custom && custom(node, view, () => {
        if (!descObj)
          return pos;
        if (descObj.parent)
          return descObj.parent.posBeforeChild(descObj);
      }, outerDeco, innerDeco);
      let dom = spec && spec.dom, contentDOM = spec && spec.contentDOM;
      if (node.isText) {
        if (!dom)
          dom = document.createTextNode(node.text);
        else if (dom.nodeType != 3)
          throw new RangeError("Text must be rendered as a DOM text node");
      } else if (!dom) {
        let spec2 = DOMSerializer.renderSpec(document, node.type.spec.toDOM(node), null, node.attrs);
        ({ dom, contentDOM } = spec2);
      }
      if (!contentDOM && !node.isText && dom.nodeName != "BR") {
        if (!dom.hasAttribute("contenteditable"))
          dom.contentEditable = "false";
        if (node.type.spec.draggable)
          dom.draggable = true;
      }
      let nodeDOM = dom;
      dom = applyOuterDeco(dom, outerDeco, node);
      if (spec)
        return descObj = new CustomNodeViewDesc(parent, node, outerDeco, innerDeco, dom, contentDOM || null, nodeDOM, spec, view, pos + 1);
      else if (node.isText)
        return new TextViewDesc(parent, node, outerDeco, innerDeco, dom, nodeDOM, view);
      else
        return new _NodeViewDesc(parent, node, outerDeco, innerDeco, dom, contentDOM || null, nodeDOM, view, pos + 1);
    }
    parseRule() {
      if (this.node.type.spec.reparseInView)
        return null;
      let rule = { node: this.node.type.name, attrs: this.node.attrs };
      if (this.node.type.whitespace == "pre")
        rule.preserveWhitespace = "full";
      if (!this.contentDOM) {
        rule.getContent = () => this.node.content;
      } else if (!this.contentLost) {
        rule.contentElement = this.contentDOM;
      } else {
        for (let i2 = this.children.length - 1; i2 >= 0; i2--) {
          let child = this.children[i2];
          if (this.dom.contains(child.dom.parentNode)) {
            rule.contentElement = child.dom.parentNode;
            break;
          }
        }
        if (!rule.contentElement)
          rule.getContent = () => Fragment.empty;
      }
      return rule;
    }
    matchesNode(node, outerDeco, innerDeco) {
      return this.dirty == NOT_DIRTY && node.eq(this.node) && sameOuterDeco(outerDeco, this.outerDeco) && innerDeco.eq(this.innerDeco);
    }
    get size() {
      return this.node.nodeSize;
    }
    get border() {
      return this.node.isLeaf ? 0 : 1;
    }
    // Syncs `this.children` to match `this.node.content` and the local
    // decorations, possibly introducing nesting for marks. Then, in a
    // separate step, syncs the DOM inside `this.contentDOM` to
    // `this.children`.
    updateChildren(view, pos) {
      let inline = this.node.inlineContent, off = pos;
      let composition = view.composing ? this.localCompositionInfo(view, pos) : null;
      let localComposition = composition && composition.pos > -1 ? composition : null;
      let compositionInChild = composition && composition.pos < 0;
      let updater = new ViewTreeUpdater(this, localComposition && localComposition.node, view);
      iterDeco(this.node, this.innerDeco, (widget, i2, insideNode) => {
        if (widget.spec.marks)
          updater.syncToMarks(widget.spec.marks, inline, view, i2);
        else if (widget.type.side >= 0 && !insideNode)
          updater.syncToMarks(i2 == this.node.childCount ? Mark.none : this.node.child(i2).marks, inline, view, i2);
        updater.placeWidget(widget, view, off);
      }, (child, outerDeco, innerDeco, i2) => {
        updater.syncToMarks(child.marks, inline, view, i2);
        let compIndex;
        if (updater.findNodeMatch(child, outerDeco, innerDeco, i2)) ;
        else if (compositionInChild && view.state.selection.from > off && view.state.selection.to < off + child.nodeSize && (compIndex = updater.findIndexWithChild(composition.node)) > -1 && updater.updateNodeAt(child, outerDeco, innerDeco, compIndex, view)) ;
        else if (updater.updateNextNode(child, outerDeco, innerDeco, view, i2, off)) ;
        else {
          updater.addNode(child, outerDeco, innerDeco, view, off);
        }
        off += child.nodeSize;
      });
      updater.syncToMarks([], inline, view, 0);
      if (this.node.isTextblock)
        updater.addTextblockHacks();
      updater.destroyRest();
      if (updater.changed || this.dirty == CONTENT_DIRTY) {
        if (localComposition)
          this.protectLocalComposition(view, localComposition);
        renderDescs(this.contentDOM, this.children, view);
        if (ios)
          iosHacks(this.dom);
      }
    }
    localCompositionInfo(view, pos) {
      let { from: from2, to } = view.state.selection;
      if (!(view.state.selection instanceof TextSelection) || from2 < pos || to > pos + this.node.content.size)
        return null;
      let textNode = view.input.compositionNode;
      if (!textNode || !this.dom.contains(textNode.parentNode))
        return null;
      if (this.node.inlineContent) {
        let text = textNode.nodeValue;
        let textPos = findTextInFragment(this.node.content, text, from2 - pos, to - pos);
        return textPos < 0 ? null : { node: textNode, pos: textPos, text };
      } else {
        return { node: textNode, pos: -1, text: "" };
      }
    }
    protectLocalComposition(view, { node, pos, text }) {
      if (this.getDesc(node))
        return;
      let topNode = node;
      for (; ; topNode = topNode.parentNode) {
        if (topNode.parentNode == this.contentDOM)
          break;
        while (topNode.previousSibling)
          topNode.parentNode.removeChild(topNode.previousSibling);
        while (topNode.nextSibling)
          topNode.parentNode.removeChild(topNode.nextSibling);
        if (topNode.pmViewDesc)
          topNode.pmViewDesc = void 0;
      }
      let desc = new CompositionViewDesc(this, topNode, node, text);
      view.input.compositionNodes.push(desc);
      this.children = replaceNodes(this.children, pos, pos + text.length, view, desc);
    }
    // If this desc must be updated to match the given node decoration,
    // do so and return true.
    update(node, outerDeco, innerDeco, view) {
      if (this.dirty == NODE_DIRTY || !node.sameMarkup(this.node))
        return false;
      this.updateInner(node, outerDeco, innerDeco, view);
      return true;
    }
    updateInner(node, outerDeco, innerDeco, view) {
      this.updateOuterDeco(outerDeco);
      this.node = node;
      this.innerDeco = innerDeco;
      if (this.contentDOM)
        this.updateChildren(view, this.posAtStart);
      this.dirty = NOT_DIRTY;
    }
    updateOuterDeco(outerDeco) {
      if (sameOuterDeco(outerDeco, this.outerDeco))
        return;
      let needsWrap = this.nodeDOM.nodeType != 1;
      let oldDOM = this.dom;
      this.dom = patchOuterDeco(this.dom, this.nodeDOM, computeOuterDeco(this.outerDeco, this.node, needsWrap), computeOuterDeco(outerDeco, this.node, needsWrap));
      if (this.dom != oldDOM) {
        oldDOM.pmViewDesc = void 0;
        this.dom.pmViewDesc = this;
      }
      this.outerDeco = outerDeco;
    }
    // Mark this node as being the selected node.
    selectNode() {
      if (this.nodeDOM.nodeType == 1) {
        this.nodeDOM.classList.add("ProseMirror-selectednode");
        if (this.contentDOM || !this.node.type.spec.draggable)
          this.nodeDOM.draggable = true;
      }
    }
    // Remove selected node marking from this node.
    deselectNode() {
      if (this.nodeDOM.nodeType == 1) {
        this.nodeDOM.classList.remove("ProseMirror-selectednode");
        if (this.contentDOM || !this.node.type.spec.draggable)
          this.nodeDOM.removeAttribute("draggable");
      }
    }
    get domAtom() {
      return this.node.isAtom;
    }
  };
  function docViewDesc(doc3, outerDeco, innerDeco, dom, view) {
    applyOuterDeco(dom, outerDeco, doc3);
    let docView = new NodeViewDesc(void 0, doc3, outerDeco, innerDeco, dom, dom, dom, view, 0);
    if (docView.contentDOM)
      docView.updateChildren(view, 0);
    return docView;
  }
  var TextViewDesc = class _TextViewDesc extends NodeViewDesc {
    constructor(parent, node, outerDeco, innerDeco, dom, nodeDOM, view) {
      super(parent, node, outerDeco, innerDeco, dom, null, nodeDOM, view, 0);
    }
    parseRule() {
      let skip = this.nodeDOM.parentNode;
      while (skip && skip != this.dom && !skip.pmIsDeco)
        skip = skip.parentNode;
      return { skip: skip || true };
    }
    update(node, outerDeco, innerDeco, view) {
      if (this.dirty == NODE_DIRTY || this.dirty != NOT_DIRTY && !this.inParent() || !node.sameMarkup(this.node))
        return false;
      this.updateOuterDeco(outerDeco);
      if ((this.dirty != NOT_DIRTY || node.text != this.node.text) && node.text != this.nodeDOM.nodeValue) {
        this.nodeDOM.nodeValue = node.text;
        if (view.trackWrites == this.nodeDOM)
          view.trackWrites = null;
      }
      this.node = node;
      this.dirty = NOT_DIRTY;
      return true;
    }
    inParent() {
      let parentDOM = this.parent.contentDOM;
      for (let n = this.nodeDOM; n; n = n.parentNode)
        if (n == parentDOM)
          return true;
      return false;
    }
    domFromPos(pos) {
      return { node: this.nodeDOM, offset: pos };
    }
    localPosFromDOM(dom, offset, bias) {
      if (dom == this.nodeDOM)
        return this.posAtStart + Math.min(offset, this.node.text.length);
      return super.localPosFromDOM(dom, offset, bias);
    }
    ignoreMutation(mutation) {
      return mutation.type != "characterData" && mutation.type != "selection";
    }
    slice(from2, to, view) {
      let node = this.node.cut(from2, to), dom = document.createTextNode(node.text);
      return new _TextViewDesc(this.parent, node, this.outerDeco, this.innerDeco, dom, dom, view);
    }
    markDirty(from2, to) {
      super.markDirty(from2, to);
      if (this.dom != this.nodeDOM && (from2 == 0 || to == this.nodeDOM.nodeValue.length))
        this.dirty = NODE_DIRTY;
    }
    get domAtom() {
      return false;
    }
    isText(text) {
      return this.node.text == text;
    }
  };
  var TrailingHackViewDesc = class extends ViewDesc {
    parseRule() {
      return { ignore: true };
    }
    matchesHack(nodeName) {
      return this.dirty == NOT_DIRTY && this.dom.nodeName == nodeName;
    }
    get domAtom() {
      return true;
    }
    get ignoreForCoords() {
      return this.dom.nodeName == "IMG";
    }
  };
  var CustomNodeViewDesc = class extends NodeViewDesc {
    constructor(parent, node, outerDeco, innerDeco, dom, contentDOM, nodeDOM, spec, view, pos) {
      super(parent, node, outerDeco, innerDeco, dom, contentDOM, nodeDOM, view, pos);
      this.spec = spec;
    }
    // A custom `update` method gets to decide whether the update goes
    // through. If it does, and there's a `contentDOM` node, our logic
    // updates the children.
    update(node, outerDeco, innerDeco, view) {
      if (this.dirty == NODE_DIRTY)
        return false;
      if (this.spec.update && (this.node.type == node.type || this.spec.multiType)) {
        let result = this.spec.update(node, outerDeco, innerDeco);
        if (result)
          this.updateInner(node, outerDeco, innerDeco, view);
        return result;
      } else if (!this.contentDOM && !node.isLeaf) {
        return false;
      } else {
        return super.update(node, outerDeco, innerDeco, view);
      }
    }
    selectNode() {
      this.spec.selectNode ? this.spec.selectNode() : super.selectNode();
    }
    deselectNode() {
      this.spec.deselectNode ? this.spec.deselectNode() : super.deselectNode();
    }
    setSelection(anchor, head, view, force) {
      this.spec.setSelection ? this.spec.setSelection(anchor, head, view.root) : super.setSelection(anchor, head, view, force);
    }
    destroy() {
      if (this.spec.destroy)
        this.spec.destroy();
      super.destroy();
    }
    stopEvent(event) {
      return this.spec.stopEvent ? this.spec.stopEvent(event) : false;
    }
    ignoreMutation(mutation) {
      return this.spec.ignoreMutation ? this.spec.ignoreMutation(mutation) : super.ignoreMutation(mutation);
    }
  };
  function renderDescs(parentDOM, descs, view) {
    let dom = parentDOM.firstChild, written = false;
    for (let i2 = 0; i2 < descs.length; i2++) {
      let desc = descs[i2], childDOM = desc.dom;
      if (childDOM.parentNode == parentDOM) {
        while (childDOM != dom) {
          dom = rm(dom);
          written = true;
        }
        dom = dom.nextSibling;
      } else {
        written = true;
        parentDOM.insertBefore(childDOM, dom);
      }
      if (desc instanceof MarkViewDesc) {
        let pos = dom ? dom.previousSibling : parentDOM.lastChild;
        renderDescs(desc.contentDOM, desc.children, view);
        dom = pos ? pos.nextSibling : parentDOM.firstChild;
      }
    }
    while (dom) {
      dom = rm(dom);
      written = true;
    }
    if (written && view.trackWrites == parentDOM)
      view.trackWrites = null;
  }
  var OuterDecoLevel = function(nodeName) {
    if (nodeName)
      this.nodeName = nodeName;
  };
  OuterDecoLevel.prototype = /* @__PURE__ */ Object.create(null);
  var noDeco = [new OuterDecoLevel()];
  function computeOuterDeco(outerDeco, node, needsWrap) {
    if (outerDeco.length == 0)
      return noDeco;
    let top = needsWrap ? noDeco[0] : new OuterDecoLevel(), result = [top];
    for (let i2 = 0; i2 < outerDeco.length; i2++) {
      let attrs = outerDeco[i2].type.attrs;
      if (!attrs)
        continue;
      if (attrs.nodeName)
        result.push(top = new OuterDecoLevel(attrs.nodeName));
      for (let name in attrs) {
        let val = attrs[name];
        if (val == null)
          continue;
        if (needsWrap && result.length == 1)
          result.push(top = new OuterDecoLevel(node.isInline ? "span" : "div"));
        if (name == "class")
          top.class = (top.class ? top.class + " " : "") + val;
        else if (name == "style")
          top.style = (top.style ? top.style + ";" : "") + val;
        else if (name != "nodeName")
          top[name] = val;
      }
    }
    return result;
  }
  function patchOuterDeco(outerDOM, nodeDOM, prevComputed, curComputed) {
    if (prevComputed == noDeco && curComputed == noDeco)
      return nodeDOM;
    let curDOM = nodeDOM;
    for (let i2 = 0; i2 < curComputed.length; i2++) {
      let deco = curComputed[i2], prev = prevComputed[i2];
      if (i2) {
        let parent;
        if (prev && prev.nodeName == deco.nodeName && curDOM != outerDOM && (parent = curDOM.parentNode) && parent.nodeName.toLowerCase() == deco.nodeName) {
          curDOM = parent;
        } else {
          parent = document.createElement(deco.nodeName);
          parent.pmIsDeco = true;
          parent.appendChild(curDOM);
          prev = noDeco[0];
          curDOM = parent;
        }
      }
      patchAttributes(curDOM, prev || noDeco[0], deco);
    }
    return curDOM;
  }
  function patchAttributes(dom, prev, cur) {
    for (let name in prev)
      if (name != "class" && name != "style" && name != "nodeName" && !(name in cur))
        dom.removeAttribute(name);
    for (let name in cur)
      if (name != "class" && name != "style" && name != "nodeName" && cur[name] != prev[name])
        dom.setAttribute(name, cur[name]);
    if (prev.class != cur.class) {
      let prevList = prev.class ? prev.class.split(" ").filter(Boolean) : [];
      let curList = cur.class ? cur.class.split(" ").filter(Boolean) : [];
      for (let i2 = 0; i2 < prevList.length; i2++)
        if (curList.indexOf(prevList[i2]) == -1)
          dom.classList.remove(prevList[i2]);
      for (let i2 = 0; i2 < curList.length; i2++)
        if (prevList.indexOf(curList[i2]) == -1)
          dom.classList.add(curList[i2]);
      if (dom.classList.length == 0)
        dom.removeAttribute("class");
    }
    if (prev.style != cur.style) {
      if (prev.style) {
        let prop = /\s*([\w\-\xa1-\uffff]+)\s*:(?:"(?:\\.|[^"])*"|'(?:\\.|[^'])*'|\(.*?\)|[^;])*/g, m;
        while (m = prop.exec(prev.style))
          dom.style.removeProperty(m[1]);
      }
      if (cur.style)
        dom.style.cssText += cur.style;
    }
  }
  function applyOuterDeco(dom, deco, node) {
    return patchOuterDeco(dom, dom, noDeco, computeOuterDeco(deco, node, dom.nodeType != 1));
  }
  function sameOuterDeco(a, b) {
    if (a.length != b.length)
      return false;
    for (let i2 = 0; i2 < a.length; i2++)
      if (!a[i2].type.eq(b[i2].type))
        return false;
    return true;
  }
  function rm(dom) {
    let next = dom.nextSibling;
    dom.parentNode.removeChild(dom);
    return next;
  }
  var ViewTreeUpdater = class {
    constructor(top, lock, view) {
      this.lock = lock;
      this.view = view;
      this.index = 0;
      this.stack = [];
      this.changed = false;
      this.top = top;
      this.preMatch = preMatch(top.node.content, top);
    }
    // Destroy and remove the children between the given indices in
    // `this.top`.
    destroyBetween(start, end) {
      if (start == end)
        return;
      for (let i2 = start; i2 < end; i2++)
        this.top.children[i2].destroy();
      this.top.children.splice(start, end - start);
      this.changed = true;
    }
    // Destroy all remaining children in `this.top`.
    destroyRest() {
      this.destroyBetween(this.index, this.top.children.length);
    }
    // Sync the current stack of mark descs with the given array of
    // marks, reusing existing mark descs when possible.
    syncToMarks(marks2, inline, view, parentIndex) {
      let keep = 0, depth = this.stack.length >> 1;
      let maxKeep = Math.min(depth, marks2.length);
      while (keep < maxKeep && (keep == depth - 1 ? this.top : this.stack[keep + 1 << 1]).matchesMark(marks2[keep]) && marks2[keep].type.spec.spanning !== false)
        keep++;
      while (keep < depth) {
        this.destroyRest();
        this.top.dirty = NOT_DIRTY;
        this.index = this.stack.pop();
        this.top = this.stack.pop();
        depth--;
      }
      while (depth < marks2.length) {
        this.stack.push(this.top, this.index + 1);
        let found2 = -1, scanTo = this.top.children.length;
        if (parentIndex < this.preMatch.index)
          scanTo = Math.min(this.index + 3, scanTo);
        for (let i2 = this.index; i2 < scanTo; i2++) {
          let next = this.top.children[i2];
          if (next.matchesMark(marks2[depth]) && !this.isLocked(next.dom)) {
            found2 = i2;
            break;
          }
        }
        if (found2 > -1) {
          if (found2 > this.index) {
            this.changed = true;
            this.destroyBetween(this.index, found2);
          }
          this.top = this.top.children[this.index];
        } else {
          let markDesc = MarkViewDesc.create(this.top, marks2[depth], inline, view);
          this.top.children.splice(this.index, 0, markDesc);
          this.top = markDesc;
          this.changed = true;
        }
        this.index = 0;
        depth++;
      }
    }
    // Try to find a node desc matching the given data. Skip over it and
    // return true when successful.
    findNodeMatch(node, outerDeco, innerDeco, index) {
      let found2 = -1, targetDesc;
      if (index >= this.preMatch.index && (targetDesc = this.preMatch.matches[index - this.preMatch.index]).parent == this.top && targetDesc.matchesNode(node, outerDeco, innerDeco)) {
        found2 = this.top.children.indexOf(targetDesc, this.index);
      } else {
        for (let i2 = this.index, e = Math.min(this.top.children.length, i2 + 5); i2 < e; i2++) {
          let child = this.top.children[i2];
          if (child.matchesNode(node, outerDeco, innerDeco) && !this.preMatch.matched.has(child)) {
            found2 = i2;
            break;
          }
        }
      }
      if (found2 < 0)
        return false;
      this.destroyBetween(this.index, found2);
      this.index++;
      return true;
    }
    updateNodeAt(node, outerDeco, innerDeco, index, view) {
      let child = this.top.children[index];
      if (child.dirty == NODE_DIRTY && child.dom == child.contentDOM)
        child.dirty = CONTENT_DIRTY;
      if (!child.update(node, outerDeco, innerDeco, view))
        return false;
      this.destroyBetween(this.index, index);
      this.index++;
      return true;
    }
    findIndexWithChild(domNode) {
      for (; ; ) {
        let parent = domNode.parentNode;
        if (!parent)
          return -1;
        if (parent == this.top.contentDOM) {
          let desc = domNode.pmViewDesc;
          if (desc)
            for (let i2 = this.index; i2 < this.top.children.length; i2++) {
              if (this.top.children[i2] == desc)
                return i2;
            }
          return -1;
        }
        domNode = parent;
      }
    }
    // Try to update the next node, if any, to the given data. Checks
    // pre-matches to avoid overwriting nodes that could still be used.
    updateNextNode(node, outerDeco, innerDeco, view, index, pos) {
      for (let i2 = this.index; i2 < this.top.children.length; i2++) {
        let next = this.top.children[i2];
        if (next instanceof NodeViewDesc) {
          let preMatch2 = this.preMatch.matched.get(next);
          if (preMatch2 != null && preMatch2 != index)
            return false;
          let nextDOM = next.dom, updated;
          let locked = this.isLocked(nextDOM) && !(node.isText && next.node && next.node.isText && next.nodeDOM.nodeValue == node.text && next.dirty != NODE_DIRTY && sameOuterDeco(outerDeco, next.outerDeco));
          if (!locked && next.update(node, outerDeco, innerDeco, view)) {
            this.destroyBetween(this.index, i2);
            if (next.dom != nextDOM)
              this.changed = true;
            this.index++;
            return true;
          } else if (!locked && (updated = this.recreateWrapper(next, node, outerDeco, innerDeco, view, pos))) {
            this.destroyBetween(this.index, i2);
            this.top.children[this.index] = updated;
            if (updated.contentDOM) {
              updated.dirty = CONTENT_DIRTY;
              updated.updateChildren(view, pos + 1);
              updated.dirty = NOT_DIRTY;
            }
            this.changed = true;
            this.index++;
            return true;
          }
          break;
        }
      }
      return false;
    }
    // When a node with content is replaced by a different node with
    // identical content, move over its children.
    recreateWrapper(next, node, outerDeco, innerDeco, view, pos) {
      if (next.dirty || node.isAtom || !next.children.length || !next.node.content.eq(node.content) || !sameOuterDeco(outerDeco, next.outerDeco) || !innerDeco.eq(next.innerDeco))
        return null;
      let wrapper = NodeViewDesc.create(this.top, node, outerDeco, innerDeco, view, pos);
      if (wrapper.contentDOM) {
        wrapper.children = next.children;
        next.children = [];
        for (let ch of wrapper.children)
          ch.parent = wrapper;
      }
      next.destroy();
      return wrapper;
    }
    // Insert the node as a newly created node desc.
    addNode(node, outerDeco, innerDeco, view, pos) {
      let desc = NodeViewDesc.create(this.top, node, outerDeco, innerDeco, view, pos);
      if (desc.contentDOM)
        desc.updateChildren(view, pos + 1);
      this.top.children.splice(this.index++, 0, desc);
      this.changed = true;
    }
    placeWidget(widget, view, pos) {
      let next = this.index < this.top.children.length ? this.top.children[this.index] : null;
      if (next && next.matchesWidget(widget) && (widget == next.widget || !next.widget.type.toDOM.parentNode)) {
        this.index++;
      } else {
        let desc = new WidgetViewDesc(this.top, widget, view, pos);
        this.top.children.splice(this.index++, 0, desc);
        this.changed = true;
      }
    }
    // Make sure a textblock looks and behaves correctly in
    // contentEditable.
    addTextblockHacks() {
      let lastChild = this.top.children[this.index - 1], parent = this.top;
      while (lastChild instanceof MarkViewDesc) {
        parent = lastChild;
        lastChild = parent.children[parent.children.length - 1];
      }
      if (!lastChild || // Empty textblock
      !(lastChild instanceof TextViewDesc) || /\n$/.test(lastChild.node.text) || this.view.requiresGeckoHackNode && /\s$/.test(lastChild.node.text)) {
        if ((safari || chrome) && lastChild && lastChild.dom.contentEditable == "false")
          this.addHackNode("IMG", parent);
        this.addHackNode("BR", this.top);
      }
    }
    addHackNode(nodeName, parent) {
      if (parent == this.top && this.index < parent.children.length && parent.children[this.index].matchesHack(nodeName)) {
        this.index++;
      } else {
        let dom = document.createElement(nodeName);
        if (nodeName == "IMG") {
          dom.className = "ProseMirror-separator";
          dom.alt = "";
        }
        if (nodeName == "BR")
          dom.className = "ProseMirror-trailingBreak";
        let hack = new TrailingHackViewDesc(this.top, [], dom, null);
        if (parent != this.top)
          parent.children.push(hack);
        else
          parent.children.splice(this.index++, 0, hack);
        this.changed = true;
      }
    }
    isLocked(node) {
      return this.lock && (node == this.lock || node.nodeType == 1 && node.contains(this.lock.parentNode));
    }
  };
  function preMatch(frag, parentDesc) {
    let curDesc = parentDesc, descI = curDesc.children.length;
    let fI = frag.childCount, matched = /* @__PURE__ */ new Map(), matches2 = [];
    outer: while (fI > 0) {
      let desc;
      for (; ; ) {
        if (descI) {
          let next = curDesc.children[descI - 1];
          if (next instanceof MarkViewDesc) {
            curDesc = next;
            descI = next.children.length;
          } else {
            desc = next;
            descI--;
            break;
          }
        } else if (curDesc == parentDesc) {
          break outer;
        } else {
          descI = curDesc.parent.children.indexOf(curDesc);
          curDesc = curDesc.parent;
        }
      }
      let node = desc.node;
      if (!node)
        continue;
      if (node != frag.child(fI - 1))
        break;
      --fI;
      matched.set(desc, fI);
      matches2.push(desc);
    }
    return { index: fI, matched, matches: matches2.reverse() };
  }
  function compareSide(a, b) {
    return a.type.side - b.type.side;
  }
  function iterDeco(parent, deco, onWidget, onNode) {
    let locals = deco.locals(parent), offset = 0;
    if (locals.length == 0) {
      for (let i2 = 0; i2 < parent.childCount; i2++) {
        let child = parent.child(i2);
        onNode(child, locals, deco.forChild(offset, child), i2);
        offset += child.nodeSize;
      }
      return;
    }
    let decoIndex = 0, active = [], restNode = null;
    for (let parentIndex = 0; ; ) {
      let widget, widgets;
      while (decoIndex < locals.length && locals[decoIndex].to == offset) {
        let next = locals[decoIndex++];
        if (next.widget) {
          if (!widget)
            widget = next;
          else
            (widgets || (widgets = [widget])).push(next);
        }
      }
      if (widget) {
        if (widgets) {
          widgets.sort(compareSide);
          for (let i2 = 0; i2 < widgets.length; i2++)
            onWidget(widgets[i2], parentIndex, !!restNode);
        } else {
          onWidget(widget, parentIndex, !!restNode);
        }
      }
      let child, index;
      if (restNode) {
        index = -1;
        child = restNode;
        restNode = null;
      } else if (parentIndex < parent.childCount) {
        index = parentIndex;
        child = parent.child(parentIndex++);
      } else {
        break;
      }
      for (let i2 = 0; i2 < active.length; i2++)
        if (active[i2].to <= offset)
          active.splice(i2--, 1);
      while (decoIndex < locals.length && locals[decoIndex].from <= offset && locals[decoIndex].to > offset)
        active.push(locals[decoIndex++]);
      let end = offset + child.nodeSize;
      if (child.isText) {
        let cutAt = end;
        if (decoIndex < locals.length && locals[decoIndex].from < cutAt)
          cutAt = locals[decoIndex].from;
        for (let i2 = 0; i2 < active.length; i2++)
          if (active[i2].to < cutAt)
            cutAt = active[i2].to;
        if (cutAt < end) {
          restNode = child.cut(cutAt - offset);
          child = child.cut(0, cutAt - offset);
          end = cutAt;
          index = -1;
        }
      } else {
        while (decoIndex < locals.length && locals[decoIndex].to < end)
          decoIndex++;
      }
      let outerDeco = child.isInline && !child.isLeaf ? active.filter((d) => !d.inline) : active.slice();
      onNode(child, outerDeco, deco.forChild(offset, child), index);
      offset = end;
    }
  }
  function iosHacks(dom) {
    if (dom.nodeName == "UL" || dom.nodeName == "OL") {
      let oldCSS = dom.style.cssText;
      dom.style.cssText = oldCSS + "; list-style: square !important";
      window.getComputedStyle(dom).listStyle;
      dom.style.cssText = oldCSS;
    }
  }
  function findTextInFragment(frag, text, from2, to) {
    for (let i2 = 0, pos = 0; i2 < frag.childCount && pos <= to; ) {
      let child = frag.child(i2++), childStart = pos;
      pos += child.nodeSize;
      if (!child.isText)
        continue;
      let str = child.text;
      while (i2 < frag.childCount) {
        let next = frag.child(i2++);
        pos += next.nodeSize;
        if (!next.isText)
          break;
        str += next.text;
      }
      if (pos >= from2) {
        if (pos >= to && str.slice(to - text.length - childStart, to - childStart) == text)
          return to - text.length;
        let found2 = childStart < to ? str.lastIndexOf(text, to - childStart - 1) : -1;
        if (found2 >= 0 && found2 + text.length + childStart >= from2)
          return childStart + found2;
        if (from2 == to && str.length >= to + text.length - childStart && str.slice(to - childStart, to - childStart + text.length) == text)
          return to;
      }
    }
    return -1;
  }
  function replaceNodes(nodes2, from2, to, view, replacement) {
    let result = [];
    for (let i2 = 0, off = 0; i2 < nodes2.length; i2++) {
      let child = nodes2[i2], start = off, end = off += child.size;
      if (start >= to || end <= from2) {
        result.push(child);
      } else {
        if (start < from2)
          result.push(child.slice(0, from2 - start, view));
        if (replacement) {
          result.push(replacement);
          replacement = void 0;
        }
        if (end > to)
          result.push(child.slice(to - start, child.size, view));
      }
    }
    return result;
  }
  function selectionFromDOM(view, origin = null) {
    let domSel = view.domSelectionRange(), doc3 = view.state.doc;
    if (!domSel.focusNode)
      return null;
    let nearestDesc = view.docView.nearestDesc(domSel.focusNode), inWidget = nearestDesc && nearestDesc.size == 0;
    let head = view.docView.posFromDOM(domSel.focusNode, domSel.focusOffset, 1);
    if (head < 0)
      return null;
    let $head = doc3.resolve(head), anchor, selection;
    if (selectionCollapsed(domSel)) {
      anchor = head;
      while (nearestDesc && !nearestDesc.node)
        nearestDesc = nearestDesc.parent;
      let nearestDescNode = nearestDesc.node;
      if (nearestDesc && nearestDescNode.isAtom && NodeSelection.isSelectable(nearestDescNode) && nearestDesc.parent && !(nearestDescNode.isInline && isOnEdge(domSel.focusNode, domSel.focusOffset, nearestDesc.dom))) {
        let pos = nearestDesc.posBefore;
        selection = new NodeSelection(head == pos ? $head : doc3.resolve(pos));
      }
    } else {
      if (domSel instanceof view.dom.ownerDocument.defaultView.Selection && domSel.rangeCount > 1) {
        let min = head, max = head;
        for (let i2 = 0; i2 < domSel.rangeCount; i2++) {
          let range = domSel.getRangeAt(i2);
          min = Math.min(min, view.docView.posFromDOM(range.startContainer, range.startOffset, 1));
          max = Math.max(max, view.docView.posFromDOM(range.endContainer, range.endOffset, -1));
        }
        if (min < 0)
          return null;
        [anchor, head] = max == view.state.selection.anchor ? [max, min] : [min, max];
        $head = doc3.resolve(head);
      } else {
        anchor = view.docView.posFromDOM(domSel.anchorNode, domSel.anchorOffset, 1);
      }
      if (anchor < 0)
        return null;
    }
    let $anchor = doc3.resolve(anchor);
    if (!selection) {
      let bias = origin == "pointer" || view.state.selection.head < $head.pos && !inWidget ? 1 : -1;
      selection = selectionBetween(view, $anchor, $head, bias);
    }
    return selection;
  }
  function editorOwnsSelection(view) {
    return view.editable ? view.hasFocus() : hasSelection(view) && document.activeElement && document.activeElement.contains(view.dom);
  }
  function selectionToDOM(view, force = false) {
    let sel = view.state.selection;
    syncNodeSelection(view, sel);
    if (!editorOwnsSelection(view))
      return;
    let mouseDown = view.input.mouseDown;
    if (!force && chrome && mouseDown) {
      let domSel = view.domSelectionRange(), curSel = view.domObserver.currentSelection;
      if (domSel.anchorNode && curSel.anchorNode && isEquivalentPosition(domSel.anchorNode, domSel.anchorOffset, curSel.anchorNode, curSel.anchorOffset) && mouseDown.delaySelUpdate()) {
        view.domObserver.setCurSelection();
        return;
      }
    }
    view.domObserver.disconnectSelection();
    if (view.cursorWrapper) {
      selectCursorWrapper(view);
    } else {
      let { anchor, head } = sel, resetEditableFrom, resetEditableTo;
      if (brokenSelectBetweenUneditable && !(sel instanceof TextSelection)) {
        if (!sel.$from.parent.inlineContent)
          resetEditableFrom = temporarilyEditableNear(view, sel.from);
        if (!sel.empty && !sel.$from.parent.inlineContent)
          resetEditableTo = temporarilyEditableNear(view, sel.to);
      }
      view.docView.setSelection(anchor, head, view, force);
      if (brokenSelectBetweenUneditable) {
        if (resetEditableFrom)
          resetEditable(resetEditableFrom);
        if (resetEditableTo)
          resetEditable(resetEditableTo);
      }
      if (sel.visible) {
        view.dom.classList.remove("ProseMirror-hideselection");
      } else {
        view.dom.classList.add("ProseMirror-hideselection");
        if ("onselectionchange" in document)
          removeClassOnSelectionChange(view);
      }
    }
    view.domObserver.setCurSelection();
    view.domObserver.connectSelection();
  }
  var brokenSelectBetweenUneditable = safari || chrome && chrome_version < 63;
  function temporarilyEditableNear(view, pos) {
    let { node, offset } = view.docView.domFromPos(pos, 0);
    let after = offset < node.childNodes.length ? node.childNodes[offset] : null;
    let before = offset ? node.childNodes[offset - 1] : null;
    if (safari && after && after.contentEditable == "false")
      return setEditable(after);
    if ((!after || after.contentEditable == "false") && (!before || before.contentEditable == "false")) {
      if (after)
        return setEditable(after);
      else if (before)
        return setEditable(before);
    }
  }
  function setEditable(element) {
    element.contentEditable = "true";
    if (safari && element.draggable) {
      element.draggable = false;
      element.wasDraggable = true;
    }
    return element;
  }
  function resetEditable(element) {
    element.contentEditable = "false";
    if (element.wasDraggable) {
      element.draggable = true;
      element.wasDraggable = null;
    }
  }
  function removeClassOnSelectionChange(view) {
    let doc3 = view.dom.ownerDocument;
    doc3.removeEventListener("selectionchange", view.input.hideSelectionGuard);
    let domSel = view.domSelectionRange();
    let node = domSel.anchorNode, offset = domSel.anchorOffset;
    doc3.addEventListener("selectionchange", view.input.hideSelectionGuard = () => {
      if (domSel.anchorNode != node || domSel.anchorOffset != offset) {
        doc3.removeEventListener("selectionchange", view.input.hideSelectionGuard);
        setTimeout(() => {
          if (!editorOwnsSelection(view) || view.state.selection.visible)
            view.dom.classList.remove("ProseMirror-hideselection");
        }, 20);
      }
    });
  }
  function selectCursorWrapper(view) {
    let domSel = view.domSelection();
    if (!domSel)
      return;
    let node = view.cursorWrapper.dom, img = node.nodeName == "IMG";
    if (img)
      domSel.collapse(node.parentNode, domIndex(node) + 1);
    else
      domSel.collapse(node, 0);
    if (!img && !view.state.selection.visible && ie && ie_version <= 11) {
      node.disabled = true;
      node.disabled = false;
    }
  }
  function syncNodeSelection(view, sel) {
    if (sel instanceof NodeSelection) {
      let desc = view.docView.descAt(sel.from);
      if (desc != view.lastSelectedViewDesc) {
        clearNodeSelection(view);
        if (desc)
          desc.selectNode();
        view.lastSelectedViewDesc = desc;
      }
    } else {
      clearNodeSelection(view);
    }
  }
  function clearNodeSelection(view) {
    if (view.lastSelectedViewDesc) {
      if (view.lastSelectedViewDesc.parent)
        view.lastSelectedViewDesc.deselectNode();
      view.lastSelectedViewDesc = void 0;
    }
  }
  function selectionBetween(view, $anchor, $head, bias) {
    return view.someProp("createSelectionBetween", (f) => f(view, $anchor, $head)) || TextSelection.between($anchor, $head, bias);
  }
  function hasFocusAndSelection(view) {
    if (view.editable && !view.hasFocus())
      return false;
    return hasSelection(view);
  }
  function hasSelection(view) {
    let sel = view.domSelectionRange();
    if (!sel.anchorNode)
      return false;
    try {
      return view.dom.contains(sel.anchorNode.nodeType == 3 ? sel.anchorNode.parentNode : sel.anchorNode) && (view.editable || view.dom.contains(sel.focusNode.nodeType == 3 ? sel.focusNode.parentNode : sel.focusNode));
    } catch (_) {
      return false;
    }
  }
  function anchorInRightPlace(view) {
    let anchorDOM = view.docView.domFromPos(view.state.selection.anchor, 0);
    let domSel = view.domSelectionRange();
    return isEquivalentPosition(anchorDOM.node, anchorDOM.offset, domSel.anchorNode, domSel.anchorOffset);
  }
  function moveSelectionBlock(state, dir) {
    let { $anchor, $head } = state.selection;
    let $side = dir > 0 ? $anchor.max($head) : $anchor.min($head);
    let $start = !$side.parent.inlineContent ? $side : $side.depth ? state.doc.resolve(dir > 0 ? $side.after() : $side.before()) : null;
    return $start && Selection.findFrom($start, dir);
  }
  function apply(view, sel) {
    view.dispatch(view.state.tr.setSelection(sel).scrollIntoView());
    return true;
  }
  function selectHorizontally(view, dir, mods) {
    let sel = view.state.selection;
    if (sel instanceof TextSelection) {
      if (mods.indexOf("s") > -1) {
        let { $head } = sel, node = $head.textOffset ? null : dir < 0 ? $head.nodeBefore : $head.nodeAfter;
        if (!node || node.isText || !node.isLeaf)
          return false;
        let $newHead = view.state.doc.resolve($head.pos + node.nodeSize * (dir < 0 ? -1 : 1));
        return apply(view, new TextSelection(sel.$anchor, $newHead));
      } else if (!sel.empty) {
        return false;
      } else if (view.endOfTextblock(dir > 0 ? "forward" : "backward")) {
        let next = moveSelectionBlock(view.state, dir);
        if (next && next instanceof NodeSelection)
          return apply(view, next);
        return false;
      } else if (!(mac && mods.indexOf("m") > -1)) {
        let $head = sel.$head, node = $head.textOffset ? null : dir < 0 ? $head.nodeBefore : $head.nodeAfter, desc;
        if (!node || node.isText)
          return false;
        let nodePos = dir < 0 ? $head.pos - node.nodeSize : $head.pos;
        if (!(node.isAtom || (desc = view.docView.descAt(nodePos)) && !desc.contentDOM))
          return false;
        if (NodeSelection.isSelectable(node)) {
          return apply(view, new NodeSelection(dir < 0 ? view.state.doc.resolve($head.pos - node.nodeSize) : $head));
        } else if (webkit) {
          return apply(view, new TextSelection(view.state.doc.resolve(dir < 0 ? nodePos : nodePos + node.nodeSize)));
        } else {
          return false;
        }
      }
    } else if (sel instanceof NodeSelection && sel.node.isInline) {
      return apply(view, new TextSelection(dir > 0 ? sel.$to : sel.$from));
    } else {
      let next = moveSelectionBlock(view.state, dir);
      if (next)
        return apply(view, next);
      return false;
    }
  }
  function nodeLen(node) {
    return node.nodeType == 3 ? node.nodeValue.length : node.childNodes.length;
  }
  function isIgnorable(dom, dir) {
    let desc = dom.pmViewDesc;
    return desc && desc.size == 0 && (dir < 0 || dom.nextSibling || dom.nodeName != "BR");
  }
  function skipIgnoredNodes(view, dir) {
    return dir < 0 ? skipIgnoredNodesBefore(view) : skipIgnoredNodesAfter(view);
  }
  function skipIgnoredNodesBefore(view) {
    let sel = view.domSelectionRange();
    let node = sel.focusNode, offset = sel.focusOffset;
    if (!node)
      return;
    let moveNode, moveOffset, force = false;
    if (gecko && node.nodeType == 1 && offset < nodeLen(node) && isIgnorable(node.childNodes[offset], -1))
      force = true;
    for (; ; ) {
      if (offset > 0) {
        if (node.nodeType != 1) {
          break;
        } else {
          let before = node.childNodes[offset - 1];
          if (isIgnorable(before, -1)) {
            moveNode = node;
            moveOffset = --offset;
          } else if (before.nodeType == 3) {
            node = before;
            offset = node.nodeValue.length;
          } else
            break;
        }
      } else if (isBlockNode(node)) {
        break;
      } else {
        let prev = node.previousSibling;
        while (prev && isIgnorable(prev, -1)) {
          moveNode = node.parentNode;
          moveOffset = domIndex(prev);
          prev = prev.previousSibling;
        }
        if (!prev) {
          node = node.parentNode;
          if (node == view.dom)
            break;
          offset = 0;
        } else {
          node = prev;
          offset = nodeLen(node);
        }
      }
    }
    if (force)
      setSelFocus(view, node, offset);
    else if (moveNode)
      setSelFocus(view, moveNode, moveOffset);
  }
  function skipIgnoredNodesAfter(view) {
    let sel = view.domSelectionRange();
    let node = sel.focusNode, offset = sel.focusOffset;
    if (!node)
      return;
    let len = nodeLen(node);
    let moveNode, moveOffset;
    for (; ; ) {
      if (offset < len) {
        if (node.nodeType != 1)
          break;
        let after = node.childNodes[offset];
        if (isIgnorable(after, 1)) {
          moveNode = node;
          moveOffset = ++offset;
        } else
          break;
      } else if (isBlockNode(node)) {
        break;
      } else {
        let next = node.nextSibling;
        while (next && isIgnorable(next, 1)) {
          moveNode = next.parentNode;
          moveOffset = domIndex(next) + 1;
          next = next.nextSibling;
        }
        if (!next) {
          node = node.parentNode;
          if (node == view.dom)
            break;
          offset = len = 0;
        } else {
          node = next;
          offset = 0;
          len = nodeLen(node);
        }
      }
    }
    if (moveNode)
      setSelFocus(view, moveNode, moveOffset);
  }
  function isBlockNode(dom) {
    let desc = dom.pmViewDesc;
    return desc && desc.node && desc.node.isBlock;
  }
  function textNodeAfter(node, offset) {
    while (node && offset == node.childNodes.length && !hasBlockDesc(node)) {
      offset = domIndex(node) + 1;
      node = node.parentNode;
    }
    while (node && offset < node.childNodes.length) {
      let next = node.childNodes[offset];
      if (next.nodeType == 3)
        return next;
      if (next.nodeType == 1 && next.contentEditable == "false")
        break;
      node = next;
      offset = 0;
    }
  }
  function textNodeBefore(node, offset) {
    while (node && !offset && !hasBlockDesc(node)) {
      offset = domIndex(node);
      node = node.parentNode;
    }
    while (node && offset) {
      let next = node.childNodes[offset - 1];
      if (next.nodeType == 3)
        return next;
      if (next.nodeType == 1 && next.contentEditable == "false")
        break;
      node = next;
      offset = node.childNodes.length;
    }
  }
  function setSelFocus(view, node, offset) {
    if (node.nodeType != 3) {
      let before, after;
      if (after = textNodeAfter(node, offset)) {
        node = after;
        offset = 0;
      } else if (before = textNodeBefore(node, offset)) {
        node = before;
        offset = before.nodeValue.length;
      }
    }
    let sel = view.domSelection();
    if (!sel)
      return;
    if (selectionCollapsed(sel)) {
      let range = document.createRange();
      range.setEnd(node, offset);
      range.setStart(node, offset);
      sel.removeAllRanges();
      sel.addRange(range);
    } else if (sel.extend) {
      sel.extend(node, offset);
    }
    view.domObserver.setCurSelection();
    let { state } = view;
    setTimeout(() => {
      if (view.state == state)
        selectionToDOM(view);
    }, 50);
  }
  function findDirection(view, pos) {
    let $pos = view.state.doc.resolve(pos);
    if (!(chrome || windows) && $pos.parent.inlineContent) {
      let coords = view.coordsAtPos(pos);
      if (pos > $pos.start()) {
        let before = view.coordsAtPos(pos - 1);
        let mid = (before.top + before.bottom) / 2;
        if (mid > coords.top && mid < coords.bottom && Math.abs(before.left - coords.left) > 1)
          return before.left < coords.left ? "ltr" : "rtl";
      }
      if (pos < $pos.end()) {
        let after = view.coordsAtPos(pos + 1);
        let mid = (after.top + after.bottom) / 2;
        if (mid > coords.top && mid < coords.bottom && Math.abs(after.left - coords.left) > 1)
          return after.left > coords.left ? "ltr" : "rtl";
      }
    }
    let computed = getComputedStyle(view.dom).direction;
    return computed == "rtl" ? "rtl" : "ltr";
  }
  function selectVertically(view, dir, mods) {
    let sel = view.state.selection;
    if (sel instanceof TextSelection && !sel.empty || mods.indexOf("s") > -1)
      return false;
    if (mac && mods.indexOf("m") > -1)
      return false;
    let { $from, $to } = sel;
    if (!$from.parent.inlineContent || view.endOfTextblock(dir < 0 ? "up" : "down")) {
      let next = moveSelectionBlock(view.state, dir);
      if (next && next instanceof NodeSelection)
        return apply(view, next);
    }
    if (!$from.parent.inlineContent) {
      let side = dir < 0 ? $from : $to;
      let beyond = sel instanceof AllSelection ? Selection.near(side, dir) : Selection.findFrom(side, dir);
      return beyond ? apply(view, beyond) : false;
    }
    return false;
  }
  function stopNativeHorizontalDelete(view, dir) {
    if (!(view.state.selection instanceof TextSelection))
      return true;
    let { $head, $anchor, empty: empty2 } = view.state.selection;
    if (!$head.sameParent($anchor))
      return true;
    if (!empty2)
      return false;
    if (view.endOfTextblock(dir > 0 ? "forward" : "backward"))
      return true;
    let nextNode = !$head.textOffset && (dir < 0 ? $head.nodeBefore : $head.nodeAfter);
    if (nextNode && !nextNode.isText) {
      let tr = view.state.tr;
      if (dir < 0)
        tr.delete($head.pos - nextNode.nodeSize, $head.pos);
      else
        tr.delete($head.pos, $head.pos + nextNode.nodeSize);
      view.dispatch(tr);
      return true;
    }
    return false;
  }
  function switchEditable(view, node, state) {
    view.domObserver.stop();
    node.contentEditable = state;
    view.domObserver.start();
  }
  function safariDownArrowBug(view) {
    if (!safari || view.state.selection.$head.parentOffset > 0)
      return false;
    let { focusNode, focusOffset } = view.domSelectionRange();
    if (focusNode && focusNode.nodeType == 1 && focusOffset == 0 && focusNode.firstChild && focusNode.firstChild.contentEditable == "false") {
      let child = focusNode.firstChild;
      switchEditable(view, child, "true");
      setTimeout(() => switchEditable(view, child, "false"), 20);
    }
    return false;
  }
  function getMods(event) {
    let result = "";
    if (event.ctrlKey)
      result += "c";
    if (event.metaKey)
      result += "m";
    if (event.altKey)
      result += "a";
    if (event.shiftKey)
      result += "s";
    return result;
  }
  function captureKeyDown(view, event) {
    let code2 = event.keyCode, mods = getMods(event);
    if (code2 == 8 || mac && code2 == 72 && mods == "c") {
      return stopNativeHorizontalDelete(view, -1) || skipIgnoredNodes(view, -1);
    } else if (code2 == 46 && !event.shiftKey || mac && code2 == 68 && mods == "c") {
      return stopNativeHorizontalDelete(view, 1) || skipIgnoredNodes(view, 1);
    } else if (code2 == 13 || code2 == 27) {
      return true;
    } else if (code2 == 37 || mac && code2 == 66 && mods == "c") {
      let dir = code2 == 37 ? findDirection(view, view.state.selection.from) == "ltr" ? -1 : 1 : -1;
      return selectHorizontally(view, dir, mods) || skipIgnoredNodes(view, dir);
    } else if (code2 == 39 || mac && code2 == 70 && mods == "c") {
      let dir = code2 == 39 ? findDirection(view, view.state.selection.from) == "ltr" ? 1 : -1 : 1;
      return selectHorizontally(view, dir, mods) || skipIgnoredNodes(view, dir);
    } else if (code2 == 38 || mac && code2 == 80 && mods == "c") {
      return selectVertically(view, -1, mods) || skipIgnoredNodes(view, -1);
    } else if (code2 == 40 || mac && code2 == 78 && mods == "c") {
      return safariDownArrowBug(view) || selectVertically(view, 1, mods) || skipIgnoredNodes(view, 1);
    } else if (mods == (mac ? "m" : "c") && (code2 == 66 || code2 == 73 || code2 == 89 || code2 == 90)) {
      return true;
    }
    return false;
  }
  function serializeForClipboard(view, slice2) {
    view.someProp("transformCopied", (f) => {
      slice2 = f(slice2, view);
    });
    let context = [], { content, openStart, openEnd } = slice2;
    while (openStart > 1 && openEnd > 1 && content.childCount == 1 && content.firstChild.childCount == 1) {
      openStart--;
      openEnd--;
      let node = content.firstChild;
      context.push(node.type.name, node.attrs != node.type.defaultAttrs ? node.attrs : null);
      content = node.content;
    }
    let serializer = view.someProp("clipboardSerializer") || DOMSerializer.fromSchema(view.state.schema);
    let doc3 = detachedDoc(), wrap2 = doc3.createElement("div");
    wrap2.appendChild(serializer.serializeFragment(content, { document: doc3 }));
    let firstChild = wrap2.firstChild, needsWrap, wrappers = 0;
    while (firstChild && firstChild.nodeType == 1 && (needsWrap = wrapMap[firstChild.nodeName.toLowerCase()])) {
      for (let i2 = needsWrap.length - 1; i2 >= 0; i2--) {
        let wrapper = doc3.createElement(needsWrap[i2]);
        while (wrap2.firstChild)
          wrapper.appendChild(wrap2.firstChild);
        wrap2.appendChild(wrapper);
        wrappers++;
      }
      firstChild = wrap2.firstChild;
    }
    if (firstChild && firstChild.nodeType == 1)
      firstChild.setAttribute("data-pm-slice", `${openStart} ${openEnd}${wrappers ? ` -${wrappers}` : ""} ${JSON.stringify(context)}`);
    let text = view.someProp("clipboardTextSerializer", (f) => f(slice2, view)) || slice2.content.textBetween(0, slice2.content.size, "\n\n");
    return { dom: wrap2, text, slice: slice2 };
  }
  function parseFromClipboard(view, text, html, plainText, $context) {
    let inCode = $context.parent.type.spec.code;
    let dom, slice2;
    if (!html && !text)
      return null;
    let asText = !!text && (plainText || inCode || !html);
    if (asText) {
      view.someProp("transformPastedText", (f) => {
        text = f(text, inCode || plainText, view);
      });
      if (inCode) {
        slice2 = new Slice(Fragment.from(view.state.schema.text(text.replace(/\r\n?/g, "\n"))), 0, 0);
        view.someProp("transformPasted", (f) => {
          slice2 = f(slice2, view, true);
        });
        return slice2;
      }
      let parsed = view.someProp("clipboardTextParser", (f) => f(text, $context, plainText, view));
      if (parsed) {
        slice2 = parsed;
      } else {
        let marks2 = $context.marks();
        let { schema: schema2 } = view.state, serializer = DOMSerializer.fromSchema(schema2);
        dom = document.createElement("div");
        text.split(/(?:\r\n?|\n)+/).forEach((block) => {
          let p = dom.appendChild(document.createElement("p"));
          if (block)
            p.appendChild(serializer.serializeNode(schema2.text(block, marks2)));
        });
      }
    } else {
      view.someProp("transformPastedHTML", (f) => {
        html = f(html, view);
      });
      dom = readHTML(html);
      if (webkit)
        restoreReplacedSpaces(dom);
    }
    let contextNode = dom && dom.querySelector("[data-pm-slice]");
    let sliceData = contextNode && /^(\d+) (\d+)(?: -(\d+))? (.*)/.exec(contextNode.getAttribute("data-pm-slice") || "");
    if (sliceData && sliceData[3])
      for (let i2 = +sliceData[3]; i2 > 0; i2--) {
        let child = dom.firstChild;
        while (child && child.nodeType != 1)
          child = child.nextSibling;
        if (!child)
          break;
        dom = child;
      }
    if (!slice2) {
      let parser = view.someProp("clipboardParser") || view.someProp("domParser") || DOMParser.fromSchema(view.state.schema);
      slice2 = parser.parseSlice(dom, {
        preserveWhitespace: !!(asText || sliceData),
        context: $context,
        ruleFromNode(dom2) {
          if (dom2.nodeName == "BR" && !dom2.nextSibling && dom2.parentNode && !inlineParents.test(dom2.parentNode.nodeName))
            return { ignore: true };
          return null;
        }
      });
    }
    if (sliceData) {
      slice2 = addContext(closeSlice(slice2, +sliceData[1], +sliceData[2]), sliceData[4]);
    } else {
      slice2 = Slice.maxOpen(normalizeSiblings(slice2.content, $context), true);
      if (slice2.openStart || slice2.openEnd) {
        let openStart = 0, openEnd = 0;
        for (let node = slice2.content.firstChild; openStart < slice2.openStart && !node.type.spec.isolating; openStart++, node = node.firstChild) {
        }
        for (let node = slice2.content.lastChild; openEnd < slice2.openEnd && !node.type.spec.isolating; openEnd++, node = node.lastChild) {
        }
        slice2 = closeSlice(slice2, openStart, openEnd);
      }
    }
    view.someProp("transformPasted", (f) => {
      slice2 = f(slice2, view, asText);
    });
    return slice2;
  }
  var inlineParents = /^(a|abbr|acronym|b|cite|code|del|em|i|ins|kbd|label|output|q|ruby|s|samp|span|strong|sub|sup|time|u|tt|var)$/i;
  function normalizeSiblings(fragment, $context) {
    if (fragment.childCount < 2)
      return fragment;
    for (let d = $context.depth; d >= 0; d--) {
      let parent = $context.node(d);
      let match = parent.contentMatchAt($context.index(d));
      let lastWrap, result = [];
      fragment.forEach((node) => {
        if (!result)
          return;
        let wrap2 = match.findWrapping(node.type), inLast;
        if (!wrap2)
          return result = null;
        if (inLast = result.length && lastWrap.length && addToSibling(wrap2, lastWrap, node, result[result.length - 1], 0)) {
          result[result.length - 1] = inLast;
        } else {
          if (result.length)
            result[result.length - 1] = closeRight(result[result.length - 1], lastWrap.length);
          let wrapped = withWrappers(node, wrap2);
          result.push(wrapped);
          match = match.matchType(wrapped.type);
          lastWrap = wrap2;
        }
      });
      if (result)
        return Fragment.from(result);
    }
    return fragment;
  }
  function withWrappers(node, wrap2, from2 = 0) {
    for (let i2 = wrap2.length - 1; i2 >= from2; i2--)
      node = wrap2[i2].create(null, Fragment.from(node));
    return node;
  }
  function addToSibling(wrap2, lastWrap, node, sibling, depth) {
    if (depth < wrap2.length && depth < lastWrap.length && wrap2[depth] == lastWrap[depth]) {
      let inner = addToSibling(wrap2, lastWrap, node, sibling.lastChild, depth + 1);
      if (inner)
        return sibling.copy(sibling.content.replaceChild(sibling.childCount - 1, inner));
      let match = sibling.contentMatchAt(sibling.childCount);
      if (match.matchType(depth == wrap2.length - 1 ? node.type : wrap2[depth + 1]))
        return sibling.copy(sibling.content.append(Fragment.from(withWrappers(node, wrap2, depth + 1))));
    }
  }
  function closeRight(node, depth) {
    if (depth == 0)
      return node;
    let fragment = node.content.replaceChild(node.childCount - 1, closeRight(node.lastChild, depth - 1));
    let fill = node.contentMatchAt(node.childCount).fillBefore(Fragment.empty, true);
    return node.copy(fragment.append(fill));
  }
  function closeRange(fragment, side, from2, to, depth, openEnd) {
    let node = side < 0 ? fragment.firstChild : fragment.lastChild, inner = node.content;
    if (fragment.childCount > 1)
      openEnd = 0;
    if (depth < to - 1)
      inner = closeRange(inner, side, from2, to, depth + 1, openEnd);
    if (depth >= from2)
      inner = side < 0 ? node.contentMatchAt(0).fillBefore(inner, openEnd <= depth).append(inner) : inner.append(node.contentMatchAt(node.childCount).fillBefore(Fragment.empty, true));
    return fragment.replaceChild(side < 0 ? 0 : fragment.childCount - 1, node.copy(inner));
  }
  function closeSlice(slice2, openStart, openEnd) {
    if (openStart < slice2.openStart)
      slice2 = new Slice(closeRange(slice2.content, -1, openStart, slice2.openStart, 0, slice2.openEnd), openStart, slice2.openEnd);
    if (openEnd < slice2.openEnd)
      slice2 = new Slice(closeRange(slice2.content, 1, openEnd, slice2.openEnd, 0, 0), slice2.openStart, openEnd);
    return slice2;
  }
  var wrapMap = {
    thead: ["table"],
    tbody: ["table"],
    tfoot: ["table"],
    caption: ["table"],
    colgroup: ["table"],
    col: ["table", "colgroup"],
    tr: ["table", "tbody"],
    td: ["table", "tbody", "tr"],
    th: ["table", "tbody", "tr"]
  };
  var _detachedDoc = null;
  function detachedDoc() {
    return _detachedDoc || (_detachedDoc = document.implementation.createHTMLDocument("title"));
  }
  var _policy = null;
  function maybeWrapTrusted(html) {
    let trustedTypes = window.trustedTypes;
    if (!trustedTypes)
      return html;
    if (!_policy)
      _policy = trustedTypes.defaultPolicy || trustedTypes.createPolicy("ProseMirrorClipboard", { createHTML: (s) => s });
    return _policy.createHTML(html);
  }
  function readHTML(html) {
    let metas = /^(\s*<meta [^>]*>)*/.exec(html);
    if (metas)
      html = html.slice(metas[0].length);
    let elt = detachedDoc().createElement("div");
    let firstTag = /<([a-z][^>\s]+)/i.exec(html), wrap2;
    if (wrap2 = firstTag && wrapMap[firstTag[1].toLowerCase()])
      html = wrap2.map((n) => "<" + n + ">").join("") + html + wrap2.map((n) => "</" + n + ">").reverse().join("");
    elt.innerHTML = maybeWrapTrusted(html);
    if (wrap2)
      for (let i2 = 0; i2 < wrap2.length; i2++)
        elt = elt.querySelector(wrap2[i2]) || elt;
    return elt;
  }
  function restoreReplacedSpaces(dom) {
    let nodes2 = dom.querySelectorAll(chrome ? "span:not([class]):not([style])" : "span.Apple-converted-space");
    for (let i2 = 0; i2 < nodes2.length; i2++) {
      let node = nodes2[i2];
      if (node.childNodes.length == 1 && node.textContent == "\xA0" && node.parentNode)
        node.parentNode.replaceChild(dom.ownerDocument.createTextNode(" "), node);
    }
  }
  function addContext(slice2, context) {
    if (!slice2.size)
      return slice2;
    let schema2 = slice2.content.firstChild.type.schema, array;
    try {
      array = JSON.parse(context);
    } catch (e) {
      return slice2;
    }
    let { content, openStart, openEnd } = slice2;
    for (let i2 = array.length - 2; i2 >= 0; i2 -= 2) {
      let type = schema2.nodes[array[i2]];
      if (!type || type.hasRequiredAttrs())
        break;
      content = Fragment.from(type.create(array[i2 + 1], content));
      openStart++;
      openEnd++;
    }
    return new Slice(content, openStart, openEnd);
  }
  var handlers = {};
  var editHandlers = {};
  var passiveHandlers = { touchstart: true, touchmove: true };
  var InputState = class {
    constructor() {
      this.shiftKey = false;
      this.mouseDown = null;
      this.lastKeyCode = null;
      this.lastKeyCodeTime = 0;
      this.lastClick = { time: 0, x: 0, y: 0, type: "", button: 0 };
      this.lastSelectionOrigin = null;
      this.lastSelectionTime = 0;
      this.lastIOSEnter = 0;
      this.lastIOSEnterFallbackTimeout = -1;
      this.lastFocus = 0;
      this.lastTouch = 0;
      this.lastChromeDelete = 0;
      this.composing = false;
      this.compositionNode = null;
      this.composingTimeout = -1;
      this.compositionNodes = [];
      this.compositionEndedAt = -2e8;
      this.compositionID = 1;
      this.badSafariComposition = false;
      this.compositionPendingChanges = 0;
      this.domChangeCount = 0;
      this.eventHandlers = /* @__PURE__ */ Object.create(null);
      this.hideSelectionGuard = null;
    }
  };
  function initInput(view) {
    for (let event in handlers) {
      let handler = handlers[event];
      view.dom.addEventListener(event, view.input.eventHandlers[event] = (event2) => {
        if (eventBelongsToView(view, event2) && !runCustomHandler(view, event2) && (view.editable || !(event2.type in editHandlers)))
          handler(view, event2);
      }, passiveHandlers[event] ? { passive: true } : void 0);
    }
    if (safari)
      view.dom.addEventListener("input", () => null);
    ensureListeners(view);
  }
  function setSelectionOrigin(view, origin) {
    view.input.lastSelectionOrigin = origin;
    view.input.lastSelectionTime = Date.now();
  }
  function destroyInput(view) {
    if (view.input.mouseDown)
      view.input.mouseDown.done();
    view.domObserver.stop();
    for (let type in view.input.eventHandlers)
      view.dom.removeEventListener(type, view.input.eventHandlers[type]);
    clearTimeout(view.input.composingTimeout);
    clearTimeout(view.input.lastIOSEnterFallbackTimeout);
  }
  function ensureListeners(view) {
    view.someProp("handleDOMEvents", (currentHandlers) => {
      for (let type in currentHandlers)
        if (!view.input.eventHandlers[type])
          view.dom.addEventListener(type, view.input.eventHandlers[type] = (event) => runCustomHandler(view, event));
    });
  }
  function runCustomHandler(view, event) {
    return view.someProp("handleDOMEvents", (handlers2) => {
      let handler = handlers2[event.type];
      return handler ? handler(view, event) || event.defaultPrevented : false;
    });
  }
  function eventBelongsToView(view, event) {
    if (!event.bubbles)
      return true;
    if (event.defaultPrevented)
      return false;
    for (let node = event.target; node != view.dom; node = node.parentNode)
      if (!node || node.nodeType == 11 || node.pmViewDesc && node.pmViewDesc.stopEvent(event))
        return false;
    return true;
  }
  function dispatchEvent(view, event) {
    if (!runCustomHandler(view, event) && handlers[event.type] && (view.editable || !(event.type in editHandlers)))
      handlers[event.type](view, event);
  }
  editHandlers.keydown = (view, _event) => {
    let event = _event;
    view.input.shiftKey = event.keyCode == 16 || event.shiftKey;
    if (inOrNearComposition(view))
      return;
    view.input.lastKeyCode = event.keyCode;
    view.input.lastKeyCodeTime = Date.now();
    if (android && chrome && event.keyCode == 13)
      return;
    if (event.keyCode != 229)
      view.domObserver.forceFlush();
    if (ios && event.keyCode == 13 && !event.ctrlKey && !event.altKey && !event.metaKey) {
      let now = Date.now();
      view.input.lastIOSEnter = now;
      view.input.lastIOSEnterFallbackTimeout = setTimeout(() => {
        if (view.input.lastIOSEnter == now) {
          view.someProp("handleKeyDown", (f) => f(view, keyEvent(13, "Enter")));
          view.input.lastIOSEnter = 0;
        }
      }, 200);
    } else if (view.someProp("handleKeyDown", (f) => f(view, event)) || captureKeyDown(view, event)) {
      event.preventDefault();
    } else {
      setSelectionOrigin(view, "key");
    }
  };
  editHandlers.keyup = (view, event) => {
    if (event.keyCode == 16)
      view.input.shiftKey = false;
  };
  editHandlers.keypress = (view, _event) => {
    let event = _event;
    if (inOrNearComposition(view) || !event.charCode || event.ctrlKey && !event.altKey || mac && event.metaKey)
      return;
    if (view.someProp("handleKeyPress", (f) => f(view, event))) {
      event.preventDefault();
      return;
    }
    let sel = view.state.selection;
    if (!(sel instanceof TextSelection) || !sel.$from.sameParent(sel.$to)) {
      let text = String.fromCharCode(event.charCode);
      let deflt = () => view.state.tr.insertText(text).scrollIntoView();
      if (!/[\r\n]/.test(text) && !view.someProp("handleTextInput", (f) => f(view, sel.$from.pos, sel.$to.pos, text, deflt)))
        view.dispatch(deflt());
      event.preventDefault();
    }
  };
  function eventCoords(event) {
    return { left: event.clientX, top: event.clientY };
  }
  function isNear(event, click) {
    let dx = click.x - event.clientX, dy = click.y - event.clientY;
    return dx * dx + dy * dy < 100;
  }
  function runHandlerOnContext(view, propName, pos, inside, event) {
    if (inside == -1)
      return false;
    let $pos = view.state.doc.resolve(inside);
    for (let i2 = $pos.depth + 1; i2 > 0; i2--) {
      if (view.someProp(propName, (f) => i2 > $pos.depth ? f(view, pos, $pos.nodeAfter, $pos.before(i2), event, true) : f(view, pos, $pos.node(i2), $pos.before(i2), event, false)))
        return true;
    }
    return false;
  }
  function updateSelection(view, selection, origin) {
    if (!view.focused)
      view.focus();
    if (view.state.selection.eq(selection))
      return;
    let tr = view.state.tr.setSelection(selection);
    if (origin == "pointer")
      tr.setMeta("pointer", true);
    view.dispatch(tr);
  }
  function selectClickedLeaf(view, inside) {
    if (inside == -1)
      return false;
    let $pos = view.state.doc.resolve(inside), node = $pos.nodeAfter;
    if (node && node.isAtom && NodeSelection.isSelectable(node)) {
      updateSelection(view, new NodeSelection($pos), "pointer");
      return true;
    }
    return false;
  }
  function selectClickedNode(view, inside) {
    if (inside == -1)
      return false;
    let sel = view.state.selection, selectedNode, selectAt;
    if (sel instanceof NodeSelection)
      selectedNode = sel.node;
    let $pos = view.state.doc.resolve(inside);
    for (let i2 = $pos.depth + 1; i2 > 0; i2--) {
      let node = i2 > $pos.depth ? $pos.nodeAfter : $pos.node(i2);
      if (NodeSelection.isSelectable(node)) {
        if (selectedNode && sel.$from.depth > 0 && i2 >= sel.$from.depth && $pos.before(sel.$from.depth + 1) == sel.$from.pos)
          selectAt = $pos.before(sel.$from.depth);
        else
          selectAt = $pos.before(i2);
        break;
      }
    }
    if (selectAt != null) {
      updateSelection(view, NodeSelection.create(view.state.doc, selectAt), "pointer");
      return true;
    } else {
      return false;
    }
  }
  function handleSingleClick(view, pos, inside, event, selectNode) {
    return runHandlerOnContext(view, "handleClickOn", pos, inside, event) || view.someProp("handleClick", (f) => f(view, pos, event)) || (selectNode ? selectClickedNode(view, inside) : selectClickedLeaf(view, inside));
  }
  function handleDoubleClick(view, pos, inside, event) {
    return runHandlerOnContext(view, "handleDoubleClickOn", pos, inside, event) || view.someProp("handleDoubleClick", (f) => f(view, pos, event));
  }
  function handleTripleClick(view, pos, inside, event) {
    return runHandlerOnContext(view, "handleTripleClickOn", pos, inside, event) || view.someProp("handleTripleClick", (f) => f(view, pos, event)) || defaultTripleClick(view, inside, event);
  }
  function defaultTripleClick(view, inside, event) {
    if (event.button != 0)
      return false;
    let selection = selectionForTripleClick(view, inside, true), doc3 = view.state.doc;
    if (!selection)
      return false;
    updateSelection(view, selection, "pointer");
    if (selection instanceof TextSelection && doc3.eq(view.state.doc))
      view.input.mouseDown = new TripleClickDrag(view, selection);
    return true;
  }
  function selectionForTripleClick(view, inside, selectNodes) {
    let doc3 = view.state.doc;
    if (inside == -1)
      return doc3.inlineContent ? TextSelection.create(doc3, 0, doc3.content.size) : null;
    let $pos = doc3.resolve(inside);
    for (let i2 = $pos.depth + 1; i2 > 0; i2--) {
      let node = i2 > $pos.depth ? $pos.nodeAfter : $pos.node(i2);
      let nodePos = $pos.before(i2);
      if (node.inlineContent)
        return TextSelection.create(doc3, nodePos + 1, nodePos + 1 + node.content.size);
      else if (selectNodes && NodeSelection.isSelectable(node))
        return NodeSelection.create(doc3, nodePos);
    }
    return null;
  }
  function forceDOMFlush(view) {
    return endComposition(view);
  }
  var selectNodeModifier = mac ? "metaKey" : "ctrlKey";
  handlers.mousedown = (view, _event) => {
    let event = _event;
    view.input.shiftKey = event.shiftKey;
    let flushed = forceDOMFlush(view);
    let now = Date.now(), type = "singleClick";
    if (now - view.input.lastClick.time < 500 && isNear(event, view.input.lastClick) && !event[selectNodeModifier] && view.input.lastClick.button == event.button) {
      if (view.input.lastClick.type == "singleClick")
        type = "doubleClick";
      else if (view.input.lastClick.type == "doubleClick")
        type = "tripleClick";
    }
    view.input.lastClick = { time: now, x: event.clientX, y: event.clientY, type, button: event.button };
    if (view.input.mouseDown)
      view.input.mouseDown.done();
    let pos = view.posAtCoords(eventCoords(event));
    if (!pos)
      return;
    if (type == "singleClick") {
      view.input.mouseDown = new LeftMouseDown(view, pos, event, !!flushed);
    } else if ((type == "doubleClick" ? handleDoubleClick : handleTripleClick)(view, pos.pos, pos.inside, event)) {
      event.preventDefault();
    } else {
      setSelectionOrigin(view, "pointer");
    }
  };
  var MouseDown = class {
    constructor(view) {
      this.view = view;
      this.mightDrag = null;
      view.root.addEventListener("mouseup", this.up = this.up.bind(this));
      view.root.addEventListener("mousemove", this.move = this.move.bind(this));
    }
    up(event) {
      this.done();
    }
    move(event) {
      if (event.buttons == 0)
        this.done();
    }
    done() {
      this.view.root.removeEventListener("mouseup", this.up);
      this.view.root.removeEventListener("mousemove", this.move);
      if (this.view.input.mouseDown == this)
        this.view.input.mouseDown = null;
    }
    delaySelUpdate() {
      return false;
    }
  };
  var LeftMouseDown = class extends MouseDown {
    constructor(view, pos, event, flushed) {
      super(view);
      this.pos = pos;
      this.event = event;
      this.flushed = flushed;
      this.delayedSelectionSync = false;
      this.startDoc = view.state.doc;
      this.selectNode = !!event[selectNodeModifier];
      this.allowDefault = event.shiftKey;
      let targetNode, targetPos;
      if (pos.inside > -1) {
        targetNode = view.state.doc.nodeAt(pos.inside);
        targetPos = pos.inside;
      } else {
        let $pos = view.state.doc.resolve(pos.pos);
        targetNode = $pos.parent;
        targetPos = $pos.depth ? $pos.before() : 0;
      }
      const target = flushed ? null : event.target;
      const targetDesc = target ? view.docView.nearestDesc(target, true) : null;
      this.target = targetDesc && targetDesc.nodeDOM.nodeType == 1 ? targetDesc.nodeDOM : null;
      let { selection } = view.state;
      if (event.button == 0 && (targetNode.type.spec.draggable && targetNode.type.spec.selectable !== false || selection instanceof NodeSelection && selection.from <= targetPos && selection.to > targetPos))
        this.mightDrag = {
          node: targetNode,
          pos: targetPos,
          addAttr: !!(this.target && !this.target.draggable),
          setUneditable: !!(this.target && gecko && !this.target.hasAttribute("contentEditable"))
        };
      if (this.target && this.mightDrag && (this.mightDrag.addAttr || this.mightDrag.setUneditable)) {
        this.view.domObserver.stop();
        if (this.mightDrag.addAttr)
          this.target.draggable = true;
        if (this.mightDrag.setUneditable)
          setTimeout(() => {
            if (this.view.input.mouseDown == this)
              this.target.setAttribute("contentEditable", "false");
          }, 20);
        this.view.domObserver.start();
      }
      setSelectionOrigin(view, "pointer");
    }
    done() {
      super.done();
      if (this.mightDrag && this.target) {
        this.view.domObserver.stop();
        if (this.mightDrag.addAttr)
          this.target.removeAttribute("draggable");
        if (this.mightDrag.setUneditable)
          this.target.removeAttribute("contentEditable");
        this.view.domObserver.start();
      }
      if (this.delayedSelectionSync)
        setTimeout(() => {
          if (!this.view.isDestroyed)
            selectionToDOM(this.view);
        });
    }
    up(event) {
      this.done();
      if (!this.view.dom.contains(event.target))
        return;
      let pos = this.pos;
      if (this.view.state.doc != this.startDoc)
        pos = this.view.posAtCoords(eventCoords(event));
      this.updateAllowDefault(event);
      if (this.allowDefault || !pos) {
        setSelectionOrigin(this.view, "pointer");
      } else if (handleSingleClick(this.view, pos.pos, pos.inside, event, this.selectNode)) {
        event.preventDefault();
      } else if (event.button == 0 && (this.flushed || // Safari ignores clicks on draggable elements
      safari && this.mightDrag && !this.mightDrag.node.isAtom || // Chrome will sometimes treat a node selection as a
      // cursor, but still report that the node is selected
      // when asked through getSelection. You'll then get a
      // situation where clicking at the point where that
      // (hidden) cursor is doesn't change the selection, and
      // thus doesn't get a reaction from ProseMirror. This
      // works around that.
      chrome && !this.view.state.selection.visible && Math.min(Math.abs(pos.pos - this.view.state.selection.from), Math.abs(pos.pos - this.view.state.selection.to)) <= 2)) {
        updateSelection(this.view, Selection.near(this.view.state.doc.resolve(pos.pos)), "pointer");
        event.preventDefault();
      } else {
        setSelectionOrigin(this.view, "pointer");
      }
    }
    move(event) {
      this.updateAllowDefault(event);
      setSelectionOrigin(this.view, "pointer");
      super.move(event);
    }
    updateAllowDefault(event) {
      if (!this.allowDefault && (Math.abs(this.event.x - event.clientX) > 4 || Math.abs(this.event.y - event.clientY) > 4))
        this.allowDefault = true;
    }
    delaySelUpdate() {
      if (!this.allowDefault)
        return false;
      this.delayedSelectionSync = true;
      return true;
    }
  };
  var TripleClickDrag = class extends MouseDown {
    constructor(view, startSelection) {
      super(view);
      this.startSelection = startSelection;
      this.startDoc = view.state.doc;
    }
    move(event) {
      if (event.buttons == 0 || this.view.isDestroyed || !this.view.state.doc.eq(this.startDoc)) {
        this.done();
        return;
      }
      event.preventDefault();
      setSelectionOrigin(this.view, "pointer");
      let pos = this.view.posAtCoords(eventCoords(event));
      let target = pos && selectionForTripleClick(this.view, pos.inside, false);
      if (!target)
        return;
      let { doc: doc3 } = this.view.state, start = this.startSelection;
      let [anchor, head] = target.from < start.from ? [start.to, target.from] : [start.from, target.to];
      updateSelection(this.view, TextSelection.create(doc3, anchor, head), "pointer");
    }
  };
  handlers.touchstart = (view) => {
    view.input.lastTouch = Date.now();
    forceDOMFlush(view);
    setSelectionOrigin(view, "pointer");
  };
  handlers.touchmove = (view) => {
    view.input.lastTouch = Date.now();
    setSelectionOrigin(view, "pointer");
  };
  handlers.contextmenu = (view) => forceDOMFlush(view);
  function inOrNearComposition(view, event) {
    if (view.composing)
      return true;
    if (safari && Math.abs(Date.now() - view.input.compositionEndedAt) < 500) {
      view.input.compositionEndedAt = -2e8;
      return true;
    }
    return false;
  }
  var timeoutComposition = android ? 5e3 : -1;
  editHandlers.compositionstart = editHandlers.compositionupdate = (view) => {
    if (!view.composing) {
      view.domObserver.flush();
      let { state } = view, $pos = state.selection.$to;
      if (state.selection instanceof TextSelection && (state.storedMarks || !$pos.textOffset && $pos.parentOffset && $pos.nodeBefore.marks.some((m) => m.type.spec.inclusive === false) || chrome && windows && selectionBeforeUneditable(view))) {
        view.markCursor = view.state.storedMarks || $pos.marks();
        endComposition(view, true);
        view.markCursor = null;
      } else {
        endComposition(view, !state.selection.empty);
        if (gecko && state.selection.empty && $pos.parentOffset && !$pos.textOffset && $pos.nodeBefore.marks.length) {
          let sel = view.domSelectionRange();
          for (let node = sel.focusNode, offset = sel.focusOffset; node && node.nodeType == 1 && offset != 0; ) {
            let before = offset < 0 ? node.lastChild : node.childNodes[offset - 1];
            if (!before)
              break;
            if (before.nodeType == 3) {
              let sel2 = view.domSelection();
              if (sel2)
                sel2.collapse(before, before.nodeValue.length);
              break;
            } else {
              node = before;
              offset = -1;
            }
          }
        }
      }
      view.input.composing = true;
    }
    scheduleComposeEnd(view, timeoutComposition);
  };
  function selectionBeforeUneditable(view) {
    let { focusNode, focusOffset } = view.domSelectionRange();
    if (!focusNode || focusNode.nodeType != 1 || focusOffset >= focusNode.childNodes.length)
      return false;
    let next = focusNode.childNodes[focusOffset];
    return next.nodeType == 1 && next.contentEditable == "false";
  }
  editHandlers.compositionend = (view, event) => {
    if (view.composing) {
      view.input.composing = false;
      view.input.compositionEndedAt = Date.now();
      view.input.compositionPendingChanges = view.domObserver.pendingRecords().length ? view.input.compositionID : 0;
      view.input.compositionNode = null;
      if (view.input.badSafariComposition)
        view.domObserver.forceFlush();
      else if (view.input.compositionPendingChanges)
        Promise.resolve().then(() => view.domObserver.flush());
      view.input.compositionID++;
      scheduleComposeEnd(view, 20);
    }
  };
  function scheduleComposeEnd(view, delay) {
    clearTimeout(view.input.composingTimeout);
    if (delay > -1)
      view.input.composingTimeout = setTimeout(() => endComposition(view), delay);
  }
  function clearComposition(view) {
    if (view.composing) {
      view.input.composing = false;
      view.input.compositionEndedAt = Date.now();
    }
    while (view.input.compositionNodes.length > 0)
      view.input.compositionNodes.pop().markParentsDirty();
  }
  function findCompositionNode(view) {
    let sel = view.domSelectionRange();
    if (!sel.focusNode)
      return null;
    let textBefore = textNodeBefore$1(sel.focusNode, sel.focusOffset);
    let textAfter = textNodeAfter$1(sel.focusNode, sel.focusOffset);
    if (textBefore && textAfter && textBefore != textAfter) {
      let descAfter = textAfter.pmViewDesc, lastChanged = view.domObserver.lastChangedTextNode;
      if (textBefore == lastChanged || textAfter == lastChanged)
        return lastChanged;
      if (!descAfter || !descAfter.isText(textAfter.nodeValue)) {
        return textAfter;
      } else if (view.input.compositionNode == textAfter) {
        let descBefore = textBefore.pmViewDesc;
        if (!(!descBefore || !descBefore.isText(textBefore.nodeValue)))
          return textAfter;
      }
    }
    return textBefore || textAfter;
  }
  function endComposition(view, restarting = false) {
    if (android && view.domObserver.flushingSoon >= 0)
      return;
    view.domObserver.forceFlush();
    clearComposition(view);
    if (restarting || view.docView && view.docView.dirty) {
      let sel = selectionFromDOM(view), cur = view.state.selection;
      if (sel && !sel.eq(cur))
        view.dispatch(view.state.tr.setSelection(sel));
      else if ((view.markCursor || restarting) && !cur.$from.node(cur.$from.sharedDepth(cur.to)).inlineContent)
        view.dispatch(view.state.tr.deleteSelection());
      else
        view.updateState(view.state);
      return true;
    }
    return false;
  }
  function captureCopy(view, dom) {
    if (!view.dom.parentNode)
      return;
    let wrap2 = view.dom.parentNode.appendChild(document.createElement("div"));
    wrap2.appendChild(dom);
    wrap2.style.cssText = "position: fixed; left: -10000px; top: 10px";
    let sel = getSelection(), range = document.createRange();
    range.selectNodeContents(dom);
    view.dom.blur();
    sel.removeAllRanges();
    sel.addRange(range);
    setTimeout(() => {
      if (wrap2.parentNode)
        wrap2.parentNode.removeChild(wrap2);
      view.focus();
    }, 50);
  }
  var brokenClipboardAPI = ie && ie_version < 15 || ios && webkit_version < 604;
  handlers.copy = editHandlers.cut = (view, _event) => {
    let event = _event;
    let sel = view.state.selection, cut = event.type == "cut";
    if (sel.empty)
      return;
    let data = brokenClipboardAPI ? null : event.clipboardData;
    let slice2 = sel.content(), { dom, text } = serializeForClipboard(view, slice2);
    if (data) {
      event.preventDefault();
      data.clearData();
      data.setData("text/html", dom.innerHTML);
      data.setData("text/plain", text);
    } else {
      captureCopy(view, dom);
    }
    if (cut)
      view.dispatch(view.state.tr.deleteSelection().scrollIntoView().setMeta("uiEvent", "cut"));
  };
  function sliceSingleNode(slice2) {
    return slice2.openStart == 0 && slice2.openEnd == 0 && slice2.content.childCount == 1 ? slice2.content.firstChild : null;
  }
  function capturePaste(view, event) {
    if (!view.dom.parentNode)
      return;
    let plainText = view.input.shiftKey || view.state.selection.$from.parent.type.spec.code;
    let target = view.dom.parentNode.appendChild(document.createElement(plainText ? "textarea" : "div"));
    if (!plainText)
      target.contentEditable = "true";
    target.style.cssText = "position: fixed; left: -10000px; top: 10px";
    target.focus();
    let plain = view.input.shiftKey && view.input.lastKeyCode != 45;
    setTimeout(() => {
      view.focus();
      if (target.parentNode)
        target.parentNode.removeChild(target);
      if (plainText)
        doPaste(view, target.value, null, plain, event);
      else
        doPaste(view, target.textContent, target.innerHTML, plain, event);
    }, 50);
  }
  function doPaste(view, text, html, preferPlain, event) {
    let slice2 = parseFromClipboard(view, text, html, preferPlain, view.state.selection.$from);
    if (view.someProp("handlePaste", (f) => f(view, event, slice2 || Slice.empty)))
      return true;
    if (!slice2)
      return false;
    let singleNode = sliceSingleNode(slice2);
    let tr = singleNode ? view.state.tr.replaceSelectionWith(singleNode, preferPlain) : view.state.tr.replaceSelection(slice2);
    view.dispatch(tr.scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
    return true;
  }
  function getText(clipboardData) {
    let text = clipboardData.getData("text/plain") || clipboardData.getData("Text");
    if (text)
      return text;
    let uris = clipboardData.getData("text/uri-list");
    return uris ? uris.replace(/\r?\n/g, " ") : "";
  }
  editHandlers.paste = (view, _event) => {
    let event = _event;
    if (view.composing && !android)
      return;
    let data = brokenClipboardAPI ? null : event.clipboardData;
    let plain = view.input.shiftKey && view.input.lastKeyCode != 45;
    if (data && doPaste(view, getText(data), data.getData("text/html"), plain, event))
      event.preventDefault();
    else
      capturePaste(view, event);
  };
  var Dragging = class {
    constructor(slice2, move, node) {
      this.slice = slice2;
      this.move = move;
      this.node = node;
    }
  };
  var dragCopyModifier = mac ? "altKey" : "ctrlKey";
  function dragMoves(view, event) {
    let copy2;
    view.someProp("dragCopies", (test) => {
      copy2 = copy2 || test(event);
    });
    return copy2 != null ? !copy2 : !event[dragCopyModifier];
  }
  handlers.dragstart = (view, _event) => {
    let event = _event;
    let mouseDown = view.input.mouseDown;
    if (mouseDown)
      mouseDown.done();
    if (!event.dataTransfer)
      return;
    let sel = view.state.selection;
    let pos = sel.empty ? null : view.posAtCoords(eventCoords(event));
    let node;
    if (pos && pos.pos >= sel.from && pos.pos <= (sel instanceof NodeSelection ? sel.to - 1 : sel.to)) ;
    else if (mouseDown && mouseDown.mightDrag) {
      node = NodeSelection.create(view.state.doc, mouseDown.mightDrag.pos);
    } else if (event.target && event.target.nodeType == 1) {
      let desc = view.docView.nearestDesc(event.target, true);
      if (desc && desc.node.type.spec.draggable && desc != view.docView)
        node = NodeSelection.create(view.state.doc, desc.posBefore);
    }
    let draggedSlice = (node || view.state.selection).content();
    let { dom, text, slice: slice2 } = serializeForClipboard(view, draggedSlice);
    if (!event.dataTransfer.files.length || !chrome || chrome_version > 120)
      event.dataTransfer.clearData();
    event.dataTransfer.setData(brokenClipboardAPI ? "Text" : "text/html", dom.innerHTML);
    event.dataTransfer.effectAllowed = "copyMove";
    if (!brokenClipboardAPI)
      event.dataTransfer.setData("text/plain", text);
    view.dragging = new Dragging(slice2, dragMoves(view, event), node);
  };
  handlers.dragend = (view) => {
    let dragging = view.dragging;
    window.setTimeout(() => {
      if (view.dragging == dragging)
        view.dragging = null;
    }, 50);
  };
  editHandlers.dragover = editHandlers.dragenter = (_, e) => e.preventDefault();
  editHandlers.drop = (view, event) => {
    try {
      handleDrop(view, event, view.dragging);
    } finally {
      view.dragging = null;
    }
  };
  function handleDrop(view, event, dragging) {
    if (!event.dataTransfer)
      return;
    let eventPos = view.posAtCoords(eventCoords(event));
    if (!eventPos)
      return;
    let $mouse = view.state.doc.resolve(eventPos.pos);
    let slice2 = dragging && dragging.slice;
    if (slice2) {
      view.someProp("transformPasted", (f) => {
        slice2 = f(slice2, view, false);
      });
    } else {
      slice2 = parseFromClipboard(view, getText(event.dataTransfer), brokenClipboardAPI ? null : event.dataTransfer.getData("text/html"), false, $mouse);
    }
    let move = !!(dragging && dragMoves(view, event));
    if (view.someProp("handleDrop", (f) => f(view, event, slice2 || Slice.empty, move))) {
      event.preventDefault();
      return;
    }
    if (!slice2)
      return;
    event.preventDefault();
    let insertPos = slice2 ? dropPoint(view.state.doc, $mouse.pos, slice2) : $mouse.pos;
    if (insertPos == null)
      insertPos = $mouse.pos;
    let tr = view.state.tr;
    if (move) {
      let { node } = dragging;
      if (node)
        node.replace(tr);
      else
        tr.deleteSelection();
    }
    let pos = tr.mapping.map(insertPos);
    let isNode = slice2.openStart == 0 && slice2.openEnd == 0 && slice2.content.childCount == 1;
    let beforeInsert = tr.doc;
    if (isNode)
      tr.replaceRangeWith(pos, pos, slice2.content.firstChild);
    else
      tr.replaceRange(pos, pos, slice2);
    if (tr.doc.eq(beforeInsert))
      return;
    let $pos = tr.doc.resolve(pos);
    if (isNode && NodeSelection.isSelectable(slice2.content.firstChild) && $pos.nodeAfter && $pos.nodeAfter.sameMarkup(slice2.content.firstChild)) {
      tr.setSelection(new NodeSelection($pos));
    } else {
      let end = tr.mapping.map(insertPos);
      tr.mapping.maps[tr.mapping.maps.length - 1].forEach((_from, _to, _newFrom, newTo) => end = newTo);
      tr.setSelection(selectionBetween(view, $pos, tr.doc.resolve(end)));
    }
    view.focus();
    view.dispatch(tr.setMeta("uiEvent", "drop"));
  }
  handlers.focus = (view) => {
    view.input.lastFocus = Date.now();
    if (!view.focused) {
      view.domObserver.stop();
      view.dom.classList.add("ProseMirror-focused");
      view.domObserver.start();
      view.focused = true;
      setTimeout(() => {
        if (view.docView && view.hasFocus() && !view.domObserver.currentSelection.eq(view.domSelectionRange()))
          selectionToDOM(view);
      }, 20);
    }
  };
  handlers.blur = (view, _event) => {
    let event = _event;
    if (view.focused) {
      view.domObserver.stop();
      view.dom.classList.remove("ProseMirror-focused");
      view.domObserver.start();
      if (event.relatedTarget && view.dom.contains(event.relatedTarget))
        view.domObserver.currentSelection.clear();
      view.focused = false;
    }
  };
  handlers.beforeinput = (view, _event) => {
    let event = _event;
    if (chrome && android && event.inputType == "deleteContentBackward") {
      view.domObserver.flushSoon();
      let { domChangeCount } = view.input;
      setTimeout(() => {
        if (view.input.domChangeCount != domChangeCount)
          return;
        view.dom.blur();
        view.focus();
        if (view.someProp("handleKeyDown", (f) => f(view, keyEvent(8, "Backspace"))))
          return;
        let { $cursor } = view.state.selection;
        if ($cursor && $cursor.pos > 0)
          view.dispatch(view.state.tr.delete($cursor.pos - 1, $cursor.pos).scrollIntoView());
      }, 50);
    }
  };
  for (let prop in editHandlers)
    handlers[prop] = editHandlers[prop];
  function compareObjs(a, b) {
    if (a == b)
      return true;
    for (let p in a)
      if (a[p] !== b[p])
        return false;
    for (let p in b)
      if (!(p in a))
        return false;
    return true;
  }
  var WidgetType = class _WidgetType {
    constructor(toDOM, spec) {
      this.toDOM = toDOM;
      this.spec = spec || noSpec;
      this.side = this.spec.side || 0;
    }
    map(mapping, span, offset, oldOffset) {
      let { pos, deleted } = mapping.mapResult(span.from + oldOffset, this.side < 0 ? -1 : 1);
      return deleted ? null : new Decoration(pos - offset, pos - offset, this);
    }
    valid() {
      return true;
    }
    eq(other) {
      return this == other || other instanceof _WidgetType && (this.spec.key && this.spec.key == other.spec.key || this.toDOM == other.toDOM && compareObjs(this.spec, other.spec));
    }
    destroy(node) {
      if (this.spec.destroy)
        this.spec.destroy(node);
    }
  };
  var InlineType = class _InlineType {
    constructor(attrs, spec) {
      this.attrs = attrs;
      this.spec = spec || noSpec;
    }
    map(mapping, span, offset, oldOffset) {
      let from2 = mapping.map(span.from + oldOffset, this.spec.inclusiveStart ? -1 : 1) - offset;
      let to = mapping.map(span.to + oldOffset, this.spec.inclusiveEnd ? 1 : -1) - offset;
      return from2 >= to ? null : new Decoration(from2, to, this);
    }
    valid(_, span) {
      return span.from < span.to;
    }
    eq(other) {
      return this == other || other instanceof _InlineType && compareObjs(this.attrs, other.attrs) && compareObjs(this.spec, other.spec);
    }
    static is(span) {
      return span.type instanceof _InlineType;
    }
    destroy() {
    }
  };
  var NodeType2 = class _NodeType {
    constructor(attrs, spec) {
      this.attrs = attrs;
      this.spec = spec || noSpec;
    }
    map(mapping, span, offset, oldOffset) {
      let from2 = mapping.mapResult(span.from + oldOffset, 1);
      if (from2.deleted)
        return null;
      let to = mapping.mapResult(span.to + oldOffset, -1);
      if (to.deleted || to.pos <= from2.pos)
        return null;
      return new Decoration(from2.pos - offset, to.pos - offset, this);
    }
    valid(node, span) {
      let { index, offset } = node.content.findIndex(span.from), child;
      return offset == span.from && !(child = node.child(index)).isText && offset + child.nodeSize == span.to;
    }
    eq(other) {
      return this == other || other instanceof _NodeType && compareObjs(this.attrs, other.attrs) && compareObjs(this.spec, other.spec);
    }
    destroy() {
    }
  };
  var Decoration = class _Decoration {
    /**
    @internal
    */
    constructor(from2, to, type) {
      this.from = from2;
      this.to = to;
      this.type = type;
    }
    /**
    @internal
    */
    copy(from2, to) {
      return new _Decoration(from2, to, this.type);
    }
    /**
    @internal
    */
    eq(other, offset = 0) {
      return this.type.eq(other.type) && this.from + offset == other.from && this.to + offset == other.to;
    }
    /**
    @internal
    */
    map(mapping, offset, oldOffset) {
      return this.type.map(mapping, this, offset, oldOffset);
    }
    /**
    Creates a widget decoration, which is a DOM node that's shown in
    the document at the given position. It is recommended that you
    delay rendering the widget by passing a function that will be
    called when the widget is actually drawn in a view, but you can
    also directly pass a DOM node. `getPos` can be used to find the
    widget's current document position.
    */
    static widget(pos, toDOM, spec) {
      return new _Decoration(pos, pos, new WidgetType(toDOM, spec));
    }
    /**
    Creates an inline decoration, which adds the given attributes to
    each inline node between `from` and `to`.
    */
    static inline(from2, to, attrs, spec) {
      return new _Decoration(from2, to, new InlineType(attrs, spec));
    }
    /**
    Creates a node decoration. `from` and `to` should point precisely
    before and after a node in the document. That node, and only that
    node, will receive the given attributes.
    */
    static node(from2, to, attrs, spec) {
      return new _Decoration(from2, to, new NodeType2(attrs, spec));
    }
    /**
    The spec provided when creating this decoration. Can be useful
    if you've stored extra information in that object.
    */
    get spec() {
      return this.type.spec;
    }
    /**
    @internal
    */
    get inline() {
      return this.type instanceof InlineType;
    }
    /**
    @internal
    */
    get widget() {
      return this.type instanceof WidgetType;
    }
  };
  var none = [];
  var noSpec = {};
  var DecorationSet = class _DecorationSet {
    /**
    @internal
    */
    constructor(local, children) {
      this.local = local.length ? local : none;
      this.children = children.length ? children : none;
    }
    /**
    Create a set of decorations, using the structure of the given
    document. This will consume (modify) the `decorations` array, so
    you must make a copy if you want need to preserve that.
    */
    static create(doc3, decorations) {
      return decorations.length ? buildTree(decorations, doc3, 0, noSpec) : empty;
    }
    /**
    Find all decorations in this set which touch the given range
    (including decorations that start or end directly at the
    boundaries) and match the given predicate on their spec. When
    `start` and `end` are omitted, all decorations in the set are
    considered. When `predicate` isn't given, all decorations are
    assumed to match.
    */
    find(start, end, predicate) {
      let result = [];
      this.findInner(start == null ? 0 : start, end == null ? 1e9 : end, result, 0, predicate);
      return result;
    }
    findInner(start, end, result, offset, predicate) {
      for (let i2 = 0; i2 < this.local.length; i2++) {
        let span = this.local[i2];
        if (span.from <= end && span.to >= start && (!predicate || predicate(span.spec)))
          result.push(span.copy(span.from + offset, span.to + offset));
      }
      for (let i2 = 0; i2 < this.children.length; i2 += 3) {
        if (this.children[i2] < end && this.children[i2 + 1] > start) {
          let childOff = this.children[i2] + 1;
          this.children[i2 + 2].findInner(start - childOff, end - childOff, result, offset + childOff, predicate);
        }
      }
    }
    /**
    Map the set of decorations in response to a change in the
    document.
    */
    map(mapping, doc3, options) {
      if (this == empty || mapping.maps.length == 0)
        return this;
      return this.mapInner(mapping, doc3, 0, 0, options || noSpec);
    }
    /**
    @internal
    */
    mapInner(mapping, node, offset, oldOffset, options) {
      let newLocal;
      for (let i2 = 0; i2 < this.local.length; i2++) {
        let mapped = this.local[i2].map(mapping, offset, oldOffset);
        if (mapped && mapped.type.valid(node, mapped))
          (newLocal || (newLocal = [])).push(mapped);
        else if (options.onRemove)
          options.onRemove(this.local[i2].spec);
      }
      if (this.children.length)
        return mapChildren(this.children, newLocal || [], mapping, node, offset, oldOffset, options);
      else
        return newLocal ? new _DecorationSet(newLocal.sort(byPos), none) : empty;
    }
    /**
    Add the given array of decorations to the ones in the set,
    producing a new set. Consumes the `decorations` array. Needs
    access to the current document to create the appropriate tree
    structure.
    */
    add(doc3, decorations) {
      if (!decorations.length)
        return this;
      if (this == empty)
        return _DecorationSet.create(doc3, decorations);
      return this.addInner(doc3, decorations, 0);
    }
    addInner(doc3, decorations, offset) {
      let children, childIndex = 0;
      doc3.forEach((childNode, childOffset) => {
        let baseOffset = childOffset + offset, found2;
        if (!(found2 = takeSpansForNode(decorations, childNode, baseOffset)))
          return;
        if (!children)
          children = this.children.slice();
        while (childIndex < children.length && children[childIndex] < childOffset)
          childIndex += 3;
        if (children[childIndex] == childOffset)
          children[childIndex + 2] = children[childIndex + 2].addInner(childNode, found2, baseOffset + 1);
        else
          children.splice(childIndex, 0, childOffset, childOffset + childNode.nodeSize, buildTree(found2, childNode, baseOffset + 1, noSpec));
        childIndex += 3;
      });
      let local = moveSpans(childIndex ? withoutNulls(decorations) : decorations, -offset);
      for (let i2 = 0; i2 < local.length; i2++)
        if (!local[i2].type.valid(doc3, local[i2]))
          local.splice(i2--, 1);
      return new _DecorationSet(local.length ? this.local.concat(local).sort(byPos) : this.local, children || this.children);
    }
    /**
    Create a new set that contains the decorations in this set, minus
    the ones in the given array.
    */
    remove(decorations) {
      if (decorations.length == 0 || this == empty)
        return this;
      return this.removeInner(decorations, 0);
    }
    removeInner(decorations, offset) {
      let children = this.children, local = this.local;
      for (let i2 = 0; i2 < children.length; i2 += 3) {
        let found2;
        let from2 = children[i2] + offset, to = children[i2 + 1] + offset;
        for (let j = 0, span; j < decorations.length; j++)
          if (span = decorations[j]) {
            if (span.from > from2 && span.to < to) {
              decorations[j] = null;
              (found2 || (found2 = [])).push(span);
            }
          }
        if (!found2)
          continue;
        if (children == this.children)
          children = this.children.slice();
        let removed = children[i2 + 2].removeInner(found2, from2 + 1);
        if (removed != empty) {
          children[i2 + 2] = removed;
        } else {
          children.splice(i2, 3);
          i2 -= 3;
        }
      }
      if (local.length) {
        for (let i2 = 0, span; i2 < decorations.length; i2++)
          if (span = decorations[i2]) {
            for (let j = 0; j < local.length; j++)
              if (local[j].eq(span, offset)) {
                if (local == this.local)
                  local = this.local.slice();
                local.splice(j--, 1);
              }
          }
      }
      if (children == this.children && local == this.local)
        return this;
      return local.length || children.length ? new _DecorationSet(local, children) : empty;
    }
    forChild(offset, node) {
      if (this == empty)
        return this;
      if (node.isLeaf)
        return _DecorationSet.empty;
      let child, local;
      for (let i2 = 0; i2 < this.children.length; i2 += 3)
        if (this.children[i2] >= offset) {
          if (this.children[i2] == offset)
            child = this.children[i2 + 2];
          break;
        }
      let start = offset + 1, end = start + node.content.size;
      for (let i2 = 0; i2 < this.local.length; i2++) {
        let dec = this.local[i2];
        if (dec.from < end && dec.to > start && dec.type instanceof InlineType) {
          let from2 = Math.max(start, dec.from) - start, to = Math.min(end, dec.to) - start;
          if (from2 < to)
            (local || (local = [])).push(dec.copy(from2, to));
        }
      }
      if (local) {
        let localSet = new _DecorationSet(local.sort(byPos), none);
        return child ? new DecorationGroup([localSet, child]) : localSet;
      }
      return child || empty;
    }
    /**
    @internal
    */
    eq(other) {
      if (this == other)
        return true;
      if (!(other instanceof _DecorationSet) || this.local.length != other.local.length || this.children.length != other.children.length)
        return false;
      for (let i2 = 0; i2 < this.local.length; i2++)
        if (!this.local[i2].eq(other.local[i2]))
          return false;
      for (let i2 = 0; i2 < this.children.length; i2 += 3)
        if (this.children[i2] != other.children[i2] || this.children[i2 + 1] != other.children[i2 + 1] || !this.children[i2 + 2].eq(other.children[i2 + 2]))
          return false;
      return true;
    }
    /**
    @internal
    */
    locals(node) {
      return removeOverlap(this.localsInner(node));
    }
    /**
    @internal
    */
    localsInner(node) {
      if (this == empty)
        return none;
      if (node.inlineContent || !this.local.some(InlineType.is))
        return this.local;
      let result = [];
      for (let i2 = 0; i2 < this.local.length; i2++) {
        if (!(this.local[i2].type instanceof InlineType))
          result.push(this.local[i2]);
      }
      return result;
    }
    forEachSet(f) {
      f(this);
    }
  };
  DecorationSet.empty = new DecorationSet([], []);
  DecorationSet.removeOverlap = removeOverlap;
  var empty = DecorationSet.empty;
  var DecorationGroup = class _DecorationGroup {
    constructor(members) {
      this.members = members;
    }
    map(mapping, doc3) {
      const mappedDecos = this.members.map((member) => member.map(mapping, doc3, noSpec));
      return _DecorationGroup.from(mappedDecos);
    }
    forChild(offset, child) {
      if (child.isLeaf)
        return DecorationSet.empty;
      let found2 = [];
      for (let i2 = 0; i2 < this.members.length; i2++) {
        let result = this.members[i2].forChild(offset, child);
        if (result == empty)
          continue;
        if (result instanceof _DecorationGroup)
          found2 = found2.concat(result.members);
        else
          found2.push(result);
      }
      return _DecorationGroup.from(found2);
    }
    eq(other) {
      if (!(other instanceof _DecorationGroup) || other.members.length != this.members.length)
        return false;
      for (let i2 = 0; i2 < this.members.length; i2++)
        if (!this.members[i2].eq(other.members[i2]))
          return false;
      return true;
    }
    locals(node) {
      let result, sorted = true;
      for (let i2 = 0; i2 < this.members.length; i2++) {
        let locals = this.members[i2].localsInner(node);
        if (!locals.length)
          continue;
        if (!result) {
          result = locals;
        } else {
          if (sorted) {
            result = result.slice();
            sorted = false;
          }
          for (let j = 0; j < locals.length; j++)
            result.push(locals[j]);
        }
      }
      return result ? removeOverlap(sorted ? result : result.sort(byPos)) : none;
    }
    // Create a group for the given array of decoration sets, or return
    // a single set when possible.
    static from(members) {
      switch (members.length) {
        case 0:
          return empty;
        case 1:
          return members[0];
        default:
          return new _DecorationGroup(members.every((m) => m instanceof DecorationSet) ? members : members.reduce((r, m) => r.concat(m instanceof DecorationSet ? m : m.members), []));
      }
    }
    forEachSet(f) {
      for (let i2 = 0; i2 < this.members.length; i2++)
        this.members[i2].forEachSet(f);
    }
  };
  function mapChildren(oldChildren, newLocal, mapping, node, offset, oldOffset, options) {
    let children = oldChildren.slice();
    for (let i2 = 0, baseOffset = oldOffset; i2 < mapping.maps.length; i2++) {
      let moved = 0;
      mapping.maps[i2].forEach((oldStart, oldEnd, newStart, newEnd) => {
        let dSize = newEnd - newStart - (oldEnd - oldStart);
        for (let i3 = 0; i3 < children.length; i3 += 3) {
          let end = children[i3 + 1];
          if (end < 0 || oldStart > end + baseOffset - moved)
            continue;
          let start = children[i3] + baseOffset - moved;
          if (oldEnd >= start) {
            children[i3 + 1] = oldStart <= start ? -2 : -1;
          } else if (oldStart >= baseOffset && dSize) {
            children[i3] += dSize;
            children[i3 + 1] += dSize;
          }
        }
        moved += dSize;
      });
      baseOffset = mapping.maps[i2].map(baseOffset, -1);
    }
    let mustRebuild = false;
    for (let i2 = 0; i2 < children.length; i2 += 3)
      if (children[i2 + 1] < 0) {
        if (children[i2 + 1] == -2) {
          mustRebuild = true;
          children[i2 + 1] = -1;
          continue;
        }
        let from2 = mapping.map(oldChildren[i2] + oldOffset), fromLocal = from2 - offset;
        if (fromLocal < 0 || fromLocal >= node.content.size) {
          mustRebuild = true;
          continue;
        }
        let to = mapping.map(oldChildren[i2 + 1] + oldOffset, -1), toLocal = to - offset;
        let { index, offset: childOffset } = node.content.findIndex(fromLocal);
        let childNode = node.maybeChild(index);
        if (childNode && childOffset == fromLocal && childOffset + childNode.nodeSize == toLocal) {
          let mapped = children[i2 + 2].mapInner(mapping, childNode, from2 + 1, oldChildren[i2] + oldOffset + 1, options);
          if (mapped != empty) {
            children[i2] = fromLocal;
            children[i2 + 1] = toLocal;
            children[i2 + 2] = mapped;
          } else {
            children[i2 + 1] = -2;
            mustRebuild = true;
          }
        } else {
          mustRebuild = true;
        }
      }
    if (mustRebuild) {
      let decorations = mapAndGatherRemainingDecorations(children, oldChildren, newLocal, mapping, offset, oldOffset, options);
      let built = buildTree(decorations, node, 0, options);
      newLocal = built.local;
      for (let i2 = 0; i2 < children.length; i2 += 3)
        if (children[i2 + 1] < 0) {
          children.splice(i2, 3);
          i2 -= 3;
        }
      for (let i2 = 0, j = 0; i2 < built.children.length; i2 += 3) {
        let from2 = built.children[i2];
        while (j < children.length && children[j] < from2)
          j += 3;
        children.splice(j, 0, built.children[i2], built.children[i2 + 1], built.children[i2 + 2]);
      }
    }
    return new DecorationSet(newLocal.sort(byPos), children);
  }
  function moveSpans(spans, offset) {
    if (!offset || !spans.length)
      return spans;
    let result = [];
    for (let i2 = 0; i2 < spans.length; i2++) {
      let span = spans[i2];
      result.push(new Decoration(span.from + offset, span.to + offset, span.type));
    }
    return result;
  }
  function mapAndGatherRemainingDecorations(children, oldChildren, decorations, mapping, offset, oldOffset, options) {
    function gather(set, oldOffset2) {
      for (let i2 = 0; i2 < set.local.length; i2++) {
        let mapped = set.local[i2].map(mapping, offset, oldOffset2);
        if (mapped)
          decorations.push(mapped);
        else if (options.onRemove)
          options.onRemove(set.local[i2].spec);
      }
      for (let i2 = 0; i2 < set.children.length; i2 += 3)
        gather(set.children[i2 + 2], set.children[i2] + oldOffset2 + 1);
    }
    for (let i2 = 0; i2 < children.length; i2 += 3)
      if (children[i2 + 1] == -1)
        gather(children[i2 + 2], oldChildren[i2] + oldOffset + 1);
    return decorations;
  }
  function takeSpansForNode(spans, node, offset) {
    if (node.isLeaf)
      return null;
    let end = offset + node.nodeSize, found2 = null;
    for (let i2 = 0, span; i2 < spans.length; i2++) {
      if ((span = spans[i2]) && span.from > offset && span.to < end) {
        (found2 || (found2 = [])).push(span);
        spans[i2] = null;
      }
    }
    return found2;
  }
  function withoutNulls(array) {
    let result = [];
    for (let i2 = 0; i2 < array.length; i2++)
      if (array[i2] != null)
        result.push(array[i2]);
    return result;
  }
  function buildTree(spans, node, offset, options) {
    let children = [], hasNulls = false;
    node.forEach((childNode, localStart) => {
      let found2 = takeSpansForNode(spans, childNode, localStart + offset);
      if (found2) {
        hasNulls = true;
        let subtree = buildTree(found2, childNode, offset + localStart + 1, options);
        if (subtree != empty)
          children.push(localStart, localStart + childNode.nodeSize, subtree);
      }
    });
    let locals = moveSpans(hasNulls ? withoutNulls(spans) : spans, -offset).sort(byPos);
    for (let i2 = 0; i2 < locals.length; i2++)
      if (!locals[i2].type.valid(node, locals[i2])) {
        if (options.onRemove)
          options.onRemove(locals[i2].spec);
        locals.splice(i2--, 1);
      }
    return locals.length || children.length ? new DecorationSet(locals, children) : empty;
  }
  function byPos(a, b) {
    return a.from - b.from || a.to - b.to;
  }
  function removeOverlap(spans) {
    let working = spans;
    for (let i2 = 0; i2 < working.length - 1; i2++) {
      let span = working[i2];
      if (span.from != span.to)
        for (let j = i2 + 1; j < working.length; j++) {
          let next = working[j];
          if (next.from == span.from) {
            if (next.to != span.to) {
              if (working == spans)
                working = spans.slice();
              working[j] = next.copy(next.from, span.to);
              insertAhead(working, j + 1, next.copy(span.to, next.to));
            }
            continue;
          } else {
            if (next.from < span.to) {
              if (working == spans)
                working = spans.slice();
              working[i2] = span.copy(span.from, next.from);
              insertAhead(working, j, span.copy(next.from, span.to));
            }
            break;
          }
        }
    }
    return working;
  }
  function insertAhead(array, i2, deco) {
    while (i2 < array.length && byPos(deco, array[i2]) > 0)
      i2++;
    array.splice(i2, 0, deco);
  }
  function viewDecorations(view) {
    let found2 = [];
    view.someProp("decorations", (f) => {
      let result = f(view.state);
      if (result && result != empty)
        found2.push(result);
    });
    if (view.cursorWrapper)
      found2.push(DecorationSet.create(view.state.doc, [view.cursorWrapper.deco]));
    return DecorationGroup.from(found2);
  }
  var observeOptions = {
    childList: true,
    characterData: true,
    characterDataOldValue: true,
    attributes: true,
    attributeOldValue: true,
    subtree: true
  };
  var useCharData = ie && ie_version <= 11;
  var SelectionState = class {
    constructor() {
      this.anchorNode = null;
      this.anchorOffset = 0;
      this.focusNode = null;
      this.focusOffset = 0;
    }
    set(sel) {
      this.anchorNode = sel.anchorNode;
      this.anchorOffset = sel.anchorOffset;
      this.focusNode = sel.focusNode;
      this.focusOffset = sel.focusOffset;
    }
    clear() {
      this.anchorNode = this.focusNode = null;
    }
    eq(sel) {
      return sel.anchorNode == this.anchorNode && sel.anchorOffset == this.anchorOffset && sel.focusNode == this.focusNode && sel.focusOffset == this.focusOffset;
    }
  };
  var DOMObserver = class {
    constructor(view, handleDOMChange) {
      this.view = view;
      this.handleDOMChange = handleDOMChange;
      this.queue = [];
      this.flushingSoon = -1;
      this.observer = null;
      this.currentSelection = new SelectionState();
      this.onCharData = null;
      this.suppressingSelectionUpdates = false;
      this.lastChangedTextNode = null;
      this.observer = window.MutationObserver && new window.MutationObserver((mutations) => {
        for (let i2 = 0; i2 < mutations.length; i2++)
          this.queue.push(mutations[i2]);
        if (ie && ie_version <= 11 && mutations.some((m) => m.type == "childList" && m.removedNodes.length || m.type == "characterData" && m.oldValue.length > m.target.nodeValue.length)) {
          this.flushSoon();
        } else if (safari && view.composing && mutations.some((m) => m.type == "childList" && m.target.nodeName == "TR")) {
          view.input.badSafariComposition = true;
          this.flushSoon();
        } else {
          this.flush();
        }
      });
      if (useCharData) {
        this.onCharData = (e) => {
          this.queue.push({ target: e.target, type: "characterData", oldValue: e.prevValue });
          this.flushSoon();
        };
      }
      this.onSelectionChange = this.onSelectionChange.bind(this);
    }
    flushSoon() {
      if (this.flushingSoon < 0)
        this.flushingSoon = window.setTimeout(() => {
          this.flushingSoon = -1;
          this.flush();
        }, 20);
    }
    forceFlush() {
      if (this.flushingSoon > -1) {
        window.clearTimeout(this.flushingSoon);
        this.flushingSoon = -1;
        this.flush();
      }
    }
    start() {
      if (this.observer) {
        this.observer.takeRecords();
        this.observer.observe(this.view.dom, observeOptions);
      }
      if (this.onCharData)
        this.view.dom.addEventListener("DOMCharacterDataModified", this.onCharData);
      this.connectSelection();
    }
    stop() {
      if (this.observer) {
        let take = this.observer.takeRecords();
        if (take.length) {
          for (let i2 = 0; i2 < take.length; i2++)
            this.queue.push(take[i2]);
          window.setTimeout(() => this.flush(), 20);
        }
        this.observer.disconnect();
      }
      if (this.onCharData)
        this.view.dom.removeEventListener("DOMCharacterDataModified", this.onCharData);
      this.disconnectSelection();
    }
    connectSelection() {
      this.view.dom.ownerDocument.addEventListener("selectionchange", this.onSelectionChange);
    }
    disconnectSelection() {
      this.view.dom.ownerDocument.removeEventListener("selectionchange", this.onSelectionChange);
    }
    suppressSelectionUpdates() {
      this.suppressingSelectionUpdates = true;
      setTimeout(() => this.suppressingSelectionUpdates = false, 50);
    }
    onSelectionChange() {
      if (!hasFocusAndSelection(this.view))
        return;
      if (this.suppressingSelectionUpdates)
        return selectionToDOM(this.view);
      if (ie && ie_version <= 11 && !this.view.state.selection.empty) {
        let sel = this.view.domSelectionRange();
        if (sel.focusNode && isEquivalentPosition(sel.focusNode, sel.focusOffset, sel.anchorNode, sel.anchorOffset))
          return this.flushSoon();
      }
      this.flush();
    }
    setCurSelection() {
      this.currentSelection.set(this.view.domSelectionRange());
    }
    ignoreSelectionChange(sel) {
      if (!sel.focusNode)
        return true;
      let ancestors = /* @__PURE__ */ new Set(), container;
      for (let scan = sel.focusNode; scan; scan = parentNode(scan))
        ancestors.add(scan);
      for (let scan = sel.anchorNode; scan; scan = parentNode(scan))
        if (ancestors.has(scan)) {
          container = scan;
          break;
        }
      let desc = container && this.view.docView.nearestDesc(container);
      if (desc && desc.ignoreMutation({
        type: "selection",
        target: container.nodeType == 3 ? container.parentNode : container
      })) {
        this.setCurSelection();
        return true;
      }
    }
    pendingRecords() {
      if (this.observer)
        for (let mut of this.observer.takeRecords())
          this.queue.push(mut);
      return this.queue;
    }
    flush() {
      let { view } = this;
      if (!view.docView || this.flushingSoon > -1)
        return;
      let mutations = this.pendingRecords();
      if (mutations.length)
        this.queue = [];
      let sel = view.domSelectionRange();
      let newSel = !this.suppressingSelectionUpdates && !this.currentSelection.eq(sel) && hasFocusAndSelection(view) && !this.ignoreSelectionChange(sel);
      let from2 = -1, to = -1, typeOver = false, added = [];
      if (view.editable) {
        for (let i2 = 0; i2 < mutations.length; i2++) {
          let result = this.registerMutation(mutations[i2], added);
          if (result) {
            from2 = from2 < 0 ? result.from : Math.min(result.from, from2);
            to = to < 0 ? result.to : Math.max(result.to, to);
            if (result.typeOver)
              typeOver = true;
          }
        }
      }
      if (added.some((n) => n.nodeName == "BR") && (view.input.lastKeyCode == 8 || view.input.lastKeyCode == 46 || chrome && (view.composing || view.input.compositionEndedAt > Date.now() - 50) && mutations.some((m) => m.type == "childList" && m.removedNodes.length))) {
        for (let node of added)
          if (node.nodeName == "BR" && node.parentNode) {
            let after = node.nextSibling;
            while (after && after.nodeType == 1) {
              if (after.contentEditable == "false") {
                node.parentNode.removeChild(node);
                break;
              }
              after = after.firstChild;
            }
          }
      } else if (gecko && added.length) {
        let brs = added.filter((n) => n.nodeName == "BR");
        if (brs.length == 2) {
          let [a, b] = brs;
          if (a.parentNode && a.parentNode.parentNode == b.parentNode)
            b.remove();
          else
            a.remove();
        } else {
          let { focusNode } = this.currentSelection;
          for (let br of brs) {
            let parent = br.parentNode;
            if (parent && parent.nodeName == "LI" && (!focusNode || blockParent(view, focusNode) != parent))
              br.remove();
          }
        }
      }
      let readSel = null;
      if (from2 < 0 && newSel && view.input.lastFocus > Date.now() - 200 && Math.max(view.input.lastTouch, view.input.lastClick.time) < Date.now() - 300 && selectionCollapsed(sel) && (readSel = selectionFromDOM(view)) && readSel.eq(Selection.near(view.state.doc.resolve(0), 1))) {
        view.input.lastFocus = 0;
        selectionToDOM(view);
        this.currentSelection.set(sel);
        view.scrollToSelection();
      } else if (from2 > -1 || newSel) {
        if (from2 > -1) {
          view.docView.markDirty(from2, to);
          checkCSS(view);
        }
        if (view.input.badSafariComposition) {
          view.input.badSafariComposition = false;
          fixUpBadSafariComposition(view, added);
        }
        this.handleDOMChange(from2, to, typeOver, added);
        if (view.docView && view.docView.dirty)
          view.updateState(view.state);
        else if (!this.currentSelection.eq(sel))
          selectionToDOM(view);
        this.currentSelection.set(sel);
      }
    }
    registerMutation(mut, added) {
      if (added.indexOf(mut.target) > -1)
        return null;
      let desc = this.view.docView.nearestDesc(mut.target);
      if (mut.type == "attributes" && (desc == this.view.docView || mut.attributeName == "contenteditable" || // Firefox sometimes fires spurious events for null/empty styles
      mut.attributeName == "style" && !mut.oldValue && !mut.target.getAttribute("style")))
        return null;
      if (!desc || desc.ignoreMutation(mut))
        return null;
      if (mut.type == "childList") {
        for (let i2 = 0; i2 < mut.addedNodes.length; i2++) {
          let node = mut.addedNodes[i2];
          added.push(node);
          if (node.nodeType == 3)
            this.lastChangedTextNode = node;
        }
        if (desc.contentDOM && desc.contentDOM != desc.dom && !desc.contentDOM.contains(mut.target))
          return { from: desc.posBefore, to: desc.posAfter };
        let prev = mut.previousSibling, next = mut.nextSibling;
        if (ie && ie_version <= 11 && mut.addedNodes.length) {
          for (let i2 = 0; i2 < mut.addedNodes.length; i2++) {
            let { previousSibling, nextSibling } = mut.addedNodes[i2];
            if (!previousSibling || Array.prototype.indexOf.call(mut.addedNodes, previousSibling) < 0)
              prev = previousSibling;
            if (!nextSibling || Array.prototype.indexOf.call(mut.addedNodes, nextSibling) < 0)
              next = nextSibling;
          }
        }
        let fromOffset = prev && prev.parentNode == mut.target ? domIndex(prev) + 1 : 0;
        let from2 = desc.localPosFromDOM(mut.target, fromOffset, -1);
        let toOffset = next && next.parentNode == mut.target ? domIndex(next) : mut.target.childNodes.length;
        let to = desc.localPosFromDOM(mut.target, toOffset, 1);
        return { from: from2, to };
      } else if (mut.type == "attributes") {
        return { from: desc.posAtStart - desc.border, to: desc.posAtEnd + desc.border };
      } else {
        this.lastChangedTextNode = mut.target;
        return {
          from: desc.posAtStart,
          to: desc.posAtEnd,
          // An event was generated for a text change that didn't change
          // any text. Mark the dom change to fall back to assuming the
          // selection was typed over with an identical value if it can't
          // find another change.
          typeOver: mut.target.nodeValue == mut.oldValue
        };
      }
    }
  };
  var cssChecked = /* @__PURE__ */ new WeakMap();
  var cssCheckWarned = false;
  function checkCSS(view) {
    if (cssChecked.has(view))
      return;
    cssChecked.set(view, null);
    if (["normal", "nowrap", "pre-line"].indexOf(getComputedStyle(view.dom).whiteSpace) !== -1) {
      view.requiresGeckoHackNode = gecko;
      if (cssCheckWarned)
        return;
      console["warn"]("ProseMirror expects the CSS white-space property to be set, preferably to 'pre-wrap'. It is recommended to load style/prosemirror.css from the prosemirror-view package.");
      cssCheckWarned = true;
    }
  }
  function rangeToSelectionRange(view, range) {
    let anchorNode = range.startContainer, anchorOffset = range.startOffset;
    let focusNode = range.endContainer, focusOffset = range.endOffset;
    let currentAnchor = view.domAtPos(view.state.selection.anchor);
    if (isEquivalentPosition(currentAnchor.node, currentAnchor.offset, focusNode, focusOffset))
      [anchorNode, anchorOffset, focusNode, focusOffset] = [focusNode, focusOffset, anchorNode, anchorOffset];
    return { anchorNode, anchorOffset, focusNode, focusOffset };
  }
  function safariShadowSelectionRange(view, selection) {
    if (selection.getComposedRanges) {
      let range = selection.getComposedRanges(view.root)[0];
      if (range)
        return rangeToSelectionRange(view, range);
    }
    let found2;
    function read(event) {
      event.preventDefault();
      event.stopImmediatePropagation();
      found2 = event.getTargetRanges()[0];
    }
    view.dom.addEventListener("beforeinput", read, true);
    document.execCommand("indent");
    view.dom.removeEventListener("beforeinput", read, true);
    return found2 ? rangeToSelectionRange(view, found2) : null;
  }
  function blockParent(view, node) {
    for (let p = node.parentNode; p && p != view.dom; p = p.parentNode) {
      let desc = view.docView.nearestDesc(p, true);
      if (desc && desc.node.isBlock)
        return p;
    }
    return null;
  }
  function fixUpBadSafariComposition(view, addedNodes) {
    var _a;
    let { focusNode, focusOffset } = view.domSelectionRange();
    for (let node of addedNodes) {
      if (((_a = node.parentNode) === null || _a === void 0 ? void 0 : _a.nodeName) == "TR") {
        let nextCell2 = node.nextSibling;
        while (nextCell2 && (nextCell2.nodeName != "TD" && nextCell2.nodeName != "TH"))
          nextCell2 = nextCell2.nextSibling;
        if (nextCell2) {
          let parent = nextCell2;
          for (; ; ) {
            let first = parent.firstChild;
            if (!first || first.nodeType != 1 || first.contentEditable == "false" || /^(BR|IMG)$/.test(first.nodeName))
              break;
            parent = first;
          }
          parent.insertBefore(node, parent.firstChild);
          if (focusNode == node)
            view.domSelection().collapse(node, focusOffset);
        } else {
          node.parentNode.removeChild(node);
        }
      }
    }
  }
  function parseBetween(view, from_, to_) {
    let { node: parent, fromOffset, toOffset, from: from2, to } = view.docView.parseRange(from_, to_);
    let domSel = view.domSelectionRange();
    let find;
    let anchor = domSel.anchorNode;
    if (anchor && view.dom.contains(anchor.nodeType == 1 ? anchor : anchor.parentNode)) {
      find = [{ node: anchor, offset: domSel.anchorOffset }];
      if (!selectionCollapsed(domSel))
        find.push({ node: domSel.focusNode, offset: domSel.focusOffset });
    }
    if (chrome && view.input.lastKeyCode === 8) {
      for (let off = toOffset; off > fromOffset; off--) {
        let node = parent.childNodes[off - 1], desc = node.pmViewDesc;
        if (node.nodeName == "BR" && !desc) {
          toOffset = off;
          break;
        }
        if (!desc || desc.size)
          break;
      }
    }
    let startDoc = view.state.doc;
    let parser = view.someProp("domParser") || DOMParser.fromSchema(view.state.schema);
    let $from = startDoc.resolve(from2);
    let sel = null, doc3 = parser.parse(parent, {
      topNode: $from.parent,
      topMatch: $from.parent.contentMatchAt($from.index()),
      topOpen: true,
      from: fromOffset,
      to: toOffset,
      preserveWhitespace: $from.parent.type.whitespace == "pre" ? "full" : true,
      findPositions: find,
      ruleFromNode,
      context: $from
    });
    if (find && find[0].pos != null) {
      let anchor2 = find[0].pos, head = find[1] && find[1].pos;
      if (head == null)
        head = anchor2;
      sel = { anchor: anchor2 + from2, head: head + from2 };
    }
    return { doc: doc3, sel, from: from2, to };
  }
  function ruleFromNode(dom) {
    let desc = dom.pmViewDesc;
    if (desc) {
      return desc.parseRule();
    } else if (dom.nodeName == "BR" && dom.parentNode) {
      if (safari && /^(ul|ol)$/i.test(dom.parentNode.nodeName)) {
        let skip = document.createElement("div");
        skip.appendChild(document.createElement("li"));
        return { skip };
      } else if (dom.parentNode.lastChild == dom || safari && /^(tr|table)$/i.test(dom.parentNode.nodeName)) {
        return { ignore: true };
      }
    } else if (dom.nodeName == "IMG" && dom.getAttribute("mark-placeholder")) {
      return { ignore: true };
    }
    return null;
  }
  var isInline = /^(a|abbr|acronym|b|bd[io]|big|br|button|cite|code|data(list)?|del|dfn|em|i|img|ins|kbd|label|map|mark|meter|output|q|ruby|s|samp|small|span|strong|su[bp]|time|u|tt|var)$/i;
  function readDOMChange(view, from2, to, typeOver, addedNodes) {
    let compositionID = view.input.compositionPendingChanges || (view.composing ? view.input.compositionID : 0);
    view.input.compositionPendingChanges = 0;
    if (from2 < 0) {
      let origin = view.input.lastSelectionTime > Date.now() - 50 ? view.input.lastSelectionOrigin : null;
      let newSel = selectionFromDOM(view, origin);
      if (newSel && !view.state.selection.eq(newSel)) {
        if (chrome && android && view.input.lastKeyCode === 13 && Date.now() - 100 < view.input.lastKeyCodeTime && view.someProp("handleKeyDown", (f) => f(view, keyEvent(13, "Enter"))))
          return;
        let tr = view.state.tr.setSelection(newSel);
        if (origin == "pointer")
          tr.setMeta("pointer", true);
        else if (origin == "key")
          tr.scrollIntoView();
        if (compositionID)
          tr.setMeta("composition", compositionID);
        view.dispatch(tr);
      }
      return;
    }
    let $before = view.state.doc.resolve(from2);
    let shared = $before.sharedDepth(to);
    from2 = $before.before(shared + 1);
    to = view.state.doc.resolve(to).after(shared + 1);
    let sel = view.state.selection;
    let parse = parseBetween(view, from2, to);
    let doc3 = view.state.doc, compare = doc3.slice(parse.from, parse.to);
    let preferredPos, preferredSide;
    if (view.input.lastKeyCode === 8 && Date.now() - 100 < view.input.lastKeyCodeTime) {
      preferredPos = view.state.selection.to;
      preferredSide = "end";
    } else {
      preferredPos = view.state.selection.from;
      preferredSide = "start";
    }
    view.input.lastKeyCode = null;
    let change = findDiff(compare.content, parse.doc.content, parse.from, preferredPos, preferredSide);
    if (change)
      view.input.domChangeCount++;
    if ((ios && view.input.lastIOSEnter > Date.now() - 225 || android) && addedNodes.some((n) => n.nodeType == 1 && !isInline.test(n.nodeName)) && (!change || change.endA >= change.endB) && view.someProp("handleKeyDown", (f) => f(view, keyEvent(13, "Enter")))) {
      view.input.lastIOSEnter = 0;
      return;
    }
    if (!change) {
      if (typeOver && sel instanceof TextSelection && !sel.empty && sel.$head.sameParent(sel.$anchor) && !view.composing && !(parse.sel && parse.sel.anchor != parse.sel.head)) {
        change = { start: sel.from, endA: sel.to, endB: sel.to };
      } else {
        if (parse.sel) {
          let sel2 = resolveSelection(view, view.state.doc, parse.sel);
          if (sel2 && !sel2.eq(view.state.selection)) {
            let tr = view.state.tr.setSelection(sel2);
            if (compositionID)
              tr.setMeta("composition", compositionID);
            view.dispatch(tr);
          }
        }
        return;
      }
    }
    if (view.state.selection.from < view.state.selection.to && change.start == change.endB && view.state.selection instanceof TextSelection) {
      if (change.start > view.state.selection.from && change.start <= view.state.selection.from + 2 && view.state.selection.from >= parse.from) {
        change.start = view.state.selection.from;
      } else if (change.endA < view.state.selection.to && change.endA >= view.state.selection.to - 2 && view.state.selection.to <= parse.to) {
        change.endB += view.state.selection.to - change.endA;
        change.endA = view.state.selection.to;
      }
    }
    if (ie && ie_version <= 11 && change.endB == change.start + 1 && change.endA == change.start && change.start > parse.from && parse.doc.textBetween(change.start - parse.from - 1, change.start - parse.from + 1) == " \xA0") {
      change.start--;
      change.endA--;
      change.endB--;
    }
    let $from = parse.doc.resolveNoCache(change.start - parse.from);
    let $to = parse.doc.resolveNoCache(change.endB - parse.from);
    let $fromA = doc3.resolve(change.start);
    let inlineChange = $from.sameParent($to) && $from.parent.inlineContent && $fromA.end() >= change.endA;
    if ((ios && view.input.lastIOSEnter > Date.now() - 225 && (!inlineChange || addedNodes.some((n) => n.nodeName == "DIV" || n.nodeName == "P")) || !inlineChange && $from.pos < parse.doc.content.size && (!$from.sameParent($to) || !$from.parent.inlineContent) && $from.pos < $to.pos && !/\S/.test(parse.doc.textBetween($from.pos, $to.pos, "", ""))) && view.someProp("handleKeyDown", (f) => f(view, keyEvent(13, "Enter")))) {
      view.input.lastIOSEnter = 0;
      return;
    }
    if (view.state.selection.anchor > change.start && looksLikeBackspace(doc3, change.start, change.endA, $from, $to) && view.someProp("handleKeyDown", (f) => f(view, keyEvent(8, "Backspace")))) {
      if (android && chrome)
        view.domObserver.suppressSelectionUpdates();
      return;
    }
    if (chrome && change.endB == change.start)
      view.input.lastChromeDelete = Date.now();
    if (android && !inlineChange && $from.start() != $to.start() && $to.parentOffset == 0 && $from.depth == $to.depth && parse.sel && parse.sel.anchor == parse.sel.head && parse.sel.head == change.endA) {
      change.endB -= 2;
      $to = parse.doc.resolveNoCache(change.endB - parse.from);
      setTimeout(() => {
        view.someProp("handleKeyDown", function(f) {
          return f(view, keyEvent(13, "Enter"));
        });
      }, 20);
    }
    let chFrom = change.start, chTo = change.endA;
    let mkTr = (base2) => {
      let tr = base2 || view.state.tr.replace(chFrom, chTo, parse.doc.slice(change.start - parse.from, change.endB - parse.from));
      if (parse.sel) {
        let sel2 = resolveSelection(view, tr.doc, parse.sel);
        if (sel2 && !(chrome && view.composing && sel2.empty && (change.start != change.endB || view.input.lastChromeDelete < Date.now() - 100) && (sel2.head == chFrom || sel2.head == tr.mapping.map(chTo) - 1) || ie && sel2.empty && sel2.head == chFrom))
          tr.setSelection(sel2);
      }
      if (compositionID)
        tr.setMeta("composition", compositionID);
      return tr.scrollIntoView();
    };
    let markChange;
    if (inlineChange) {
      if ($from.pos == $to.pos) {
        if (ie && ie_version <= 11 && $from.parentOffset == 0) {
          view.domObserver.suppressSelectionUpdates();
          setTimeout(() => selectionToDOM(view), 20);
        }
        let tr = mkTr(view.state.tr.delete(chFrom, chTo));
        let marks2 = doc3.resolve(change.start).marksAcross(doc3.resolve(change.endA));
        if (marks2)
          tr.ensureMarks(marks2);
        view.dispatch(tr);
      } else if (
        // Adding or removing a mark
        change.endA == change.endB && (markChange = isMarkChange($from.parent.content.cut($from.parentOffset, $to.parentOffset), $fromA.parent.content.cut($fromA.parentOffset, change.endA - $fromA.start())))
      ) {
        let tr = mkTr(view.state.tr);
        if (markChange.type == "add")
          tr.addMark(chFrom, chTo, markChange.mark);
        else
          tr.removeMark(chFrom, chTo, markChange.mark);
        view.dispatch(tr);
      } else if ($from.parent.child($from.index()).isText && $from.index() == $to.index() - ($to.textOffset ? 0 : 1)) {
        let text = $from.parent.textBetween($from.parentOffset, $to.parentOffset);
        let deflt = () => mkTr(view.state.tr.insertText(text, chFrom, chTo));
        if (!view.someProp("handleTextInput", (f) => f(view, chFrom, chTo, text, deflt)))
          view.dispatch(deflt());
      } else {
        view.dispatch(mkTr());
      }
    } else {
      view.dispatch(mkTr());
    }
  }
  function resolveSelection(view, doc3, parsedSel) {
    if (Math.max(parsedSel.anchor, parsedSel.head) > doc3.content.size)
      return null;
    return selectionBetween(view, doc3.resolve(parsedSel.anchor), doc3.resolve(parsedSel.head));
  }
  function isMarkChange(cur, prev) {
    let curMarks = cur.firstChild.marks, prevMarks = prev.firstChild.marks;
    let added = curMarks, removed = prevMarks, type, mark, update;
    for (let i2 = 0; i2 < prevMarks.length; i2++)
      added = prevMarks[i2].removeFromSet(added);
    for (let i2 = 0; i2 < curMarks.length; i2++)
      removed = curMarks[i2].removeFromSet(removed);
    if (added.length == 1 && removed.length == 0) {
      mark = added[0];
      type = "add";
      update = (node) => node.mark(mark.addToSet(node.marks));
    } else if (added.length == 0 && removed.length == 1) {
      mark = removed[0];
      type = "remove";
      update = (node) => node.mark(mark.removeFromSet(node.marks));
    } else {
      return null;
    }
    let updated = [];
    for (let i2 = 0; i2 < prev.childCount; i2++)
      updated.push(update(prev.child(i2)));
    if (Fragment.from(updated).eq(cur))
      return { mark, type };
  }
  function looksLikeBackspace(old, start, end, $newStart, $newEnd) {
    if (
      // The content must have shrunk
      end - start <= $newEnd.pos - $newStart.pos || // newEnd must point directly at or after the end of the block that newStart points into
      skipClosingAndOpening($newStart, true, false) < $newEnd.pos
    )
      return false;
    let $start = old.resolve(start);
    if (!$newStart.parent.isTextblock) {
      let after = $start.nodeAfter;
      return after != null && end == start + after.nodeSize;
    }
    if ($start.parentOffset < $start.parent.content.size || !$start.parent.isTextblock)
      return false;
    let $next = old.resolve(skipClosingAndOpening($start, true, true));
    if (!$next.parent.isTextblock || $next.pos > end || skipClosingAndOpening($next, true, false) < end)
      return false;
    return $newStart.parent.content.cut($newStart.parentOffset).eq($next.parent.content);
  }
  function skipClosingAndOpening($pos, fromEnd, mayOpen) {
    let depth = $pos.depth, end = fromEnd ? $pos.end() : $pos.pos;
    while (depth > 0 && (fromEnd || $pos.indexAfter(depth) == $pos.node(depth).childCount)) {
      depth--;
      end++;
      fromEnd = false;
    }
    if (mayOpen) {
      let next = $pos.node(depth).maybeChild($pos.indexAfter(depth));
      while (next && !next.isLeaf) {
        next = next.firstChild;
        end++;
      }
    }
    return end;
  }
  function findDiff(a, b, pos, preferredPos, preferredSide) {
    let start = a.findDiffStart(b, pos), lenA = pos + a.size, lenB = pos + b.size;
    if (start == null)
      return null;
    let { a: endA, b: endB } = a.findDiffEnd(b, lenA, lenB);
    if (preferredSide == "end") {
      let adjust = Math.max(0, start - Math.min(endA, endB));
      preferredPos -= endA + adjust - start;
    }
    if (endA < start && lenA < lenB) {
      let move = preferredPos <= start && preferredPos >= endA ? start - preferredPos : 0;
      start -= move;
      endB = start + (endB - endA);
      endA = start;
    } else if (endB < start) {
      let move = preferredPos <= start && preferredPos >= endB ? start - preferredPos : 0;
      start -= move;
      endA = start + (endA - endB);
      endB = start;
    }
    return { start, endA, endB };
  }
  var EditorView = class {
    /**
    Create a view. `place` may be a DOM node that the editor should
    be appended to, a function that will place it into the document,
    or an object whose `mount` property holds the node to use as the
    document container. If it is `null`, the editor will not be
    added to the document.
    */
    constructor(place, props) {
      this._root = null;
      this.focused = false;
      this.trackWrites = null;
      this.mounted = false;
      this.markCursor = null;
      this.cursorWrapper = null;
      this.lastSelectedViewDesc = void 0;
      this.input = new InputState();
      this.prevDirectPlugins = [];
      this.pluginViews = [];
      this.requiresGeckoHackNode = false;
      this.dragging = null;
      this._props = props;
      this.state = props.state;
      this.directPlugins = props.plugins || [];
      this.directPlugins.forEach(checkStateComponent);
      this.dispatch = this.dispatch.bind(this);
      this.dom = place && place.mount || document.createElement("div");
      if (place) {
        if (place.appendChild)
          place.appendChild(this.dom);
        else if (typeof place == "function")
          place(this.dom);
        else if (place.mount)
          this.mounted = true;
      }
      this.editable = getEditable(this);
      updateCursorWrapper(this);
      this.nodeViews = buildNodeViews(this);
      this.docView = docViewDesc(this.state.doc, computeDocDeco(this), viewDecorations(this), this.dom, this);
      this.domObserver = new DOMObserver(this, (from2, to, typeOver, added) => readDOMChange(this, from2, to, typeOver, added));
      this.domObserver.start();
      initInput(this);
      this.updatePluginViews();
    }
    /**
    Holds `true` when a
    [composition](https://w3c.github.io/uievents/#events-compositionevents)
    is active.
    */
    get composing() {
      return this.input.composing;
    }
    /**
    The view's current [props](https://prosemirror.net/docs/ref/#view.EditorProps).
    */
    get props() {
      if (this._props.state != this.state) {
        let prev = this._props;
        this._props = {};
        for (let name in prev)
          this._props[name] = prev[name];
        this._props.state = this.state;
      }
      return this._props;
    }
    /**
    Update the view's props. Will immediately cause an update to
    the DOM.
    */
    update(props) {
      if (props.handleDOMEvents != this._props.handleDOMEvents)
        ensureListeners(this);
      let prevProps = this._props;
      this._props = props;
      if (props.plugins) {
        props.plugins.forEach(checkStateComponent);
        this.directPlugins = props.plugins;
      }
      this.updateStateInner(props.state, prevProps);
    }
    /**
    Update the view by updating existing props object with the object
    given as argument. Equivalent to `view.update(Object.assign({},
    view.props, props))`.
    */
    setProps(props) {
      let updated = {};
      for (let name in this._props)
        updated[name] = this._props[name];
      updated.state = this.state;
      for (let name in props)
        updated[name] = props[name];
      this.update(updated);
    }
    /**
    Update the editor's `state` prop, without touching any of the
    other props.
    */
    updateState(state) {
      this.updateStateInner(state, this._props);
    }
    updateStateInner(state, prevProps) {
      var _a;
      let prev = this.state, redraw = false, updateSel = false;
      if (state.storedMarks && this.composing) {
        clearComposition(this);
        updateSel = true;
      }
      this.state = state;
      let pluginsChanged = prev.plugins != state.plugins || this._props.plugins != prevProps.plugins;
      if (pluginsChanged || this._props.plugins != prevProps.plugins || this._props.nodeViews != prevProps.nodeViews) {
        let nodeViews = buildNodeViews(this);
        if (changedNodeViews(nodeViews, this.nodeViews)) {
          this.nodeViews = nodeViews;
          redraw = true;
        }
      }
      if (pluginsChanged || prevProps.handleDOMEvents != this._props.handleDOMEvents) {
        ensureListeners(this);
      }
      this.editable = getEditable(this);
      updateCursorWrapper(this);
      let innerDeco = viewDecorations(this), outerDeco = computeDocDeco(this);
      let scroll = prev.plugins != state.plugins && !prev.doc.eq(state.doc) ? "reset" : state.scrollToSelection > prev.scrollToSelection ? "to selection" : "preserve";
      let updateDoc = redraw || !this.docView.matchesNode(state.doc, outerDeco, innerDeco);
      if (updateDoc || !state.selection.eq(prev.selection))
        updateSel = true;
      let oldScrollPos = scroll == "preserve" && updateSel && this.dom.style.overflowAnchor == null && storeScrollPos(this);
      if (updateSel) {
        this.domObserver.stop();
        let forceSelUpdate = updateDoc && (ie || chrome) && !this.composing && !prev.selection.empty && !state.selection.empty && selectionContextChanged(prev.selection, state.selection);
        if (updateDoc) {
          let chromeKludge = chrome ? this.trackWrites = this.domSelectionRange().focusNode : null;
          if (this.composing)
            this.input.compositionNode = findCompositionNode(this);
          if (redraw || !this.docView.update(state.doc, outerDeco, innerDeco, this)) {
            this.docView.updateOuterDeco(outerDeco);
            this.docView.destroy();
            this.docView = docViewDesc(state.doc, outerDeco, innerDeco, this.dom, this);
          }
          if (chromeKludge && (!this.trackWrites || !this.dom.contains(this.trackWrites)))
            forceSelUpdate = true;
        }
        let mouseDown = this.input.mouseDown;
        if (forceSelUpdate || !(mouseDown && this.domObserver.currentSelection.eq(this.domSelectionRange()) && anchorInRightPlace(this) && mouseDown.delaySelUpdate())) {
          selectionToDOM(this, forceSelUpdate);
        } else {
          syncNodeSelection(this, state.selection);
          this.domObserver.setCurSelection();
        }
        this.domObserver.start();
      }
      this.updatePluginViews(prev);
      if (((_a = this.dragging) === null || _a === void 0 ? void 0 : _a.node) && !prev.doc.eq(state.doc))
        this.updateDraggedNode(this.dragging, prev);
      if (scroll == "reset") {
        this.dom.scrollTop = 0;
      } else if (scroll == "to selection") {
        this.scrollToSelection();
      } else if (oldScrollPos) {
        resetScrollPos(oldScrollPos);
      }
    }
    /**
    @internal
    */
    scrollToSelection() {
      let startDOM = this.domSelectionRange().focusNode;
      if (!startDOM || !this.dom.contains(startDOM.nodeType == 1 ? startDOM : startDOM.parentNode)) ;
      else if (this.someProp("handleScrollToSelection", (f) => f(this))) ;
      else if (this.state.selection instanceof NodeSelection) {
        let target = this.docView.domAfterPos(this.state.selection.from);
        if (target.nodeType == 1)
          scrollRectIntoView(this, target.getBoundingClientRect(), startDOM);
      } else {
        scrollRectIntoView(this, this.coordsAtPos(this.state.selection.head, 1), startDOM);
      }
    }
    destroyPluginViews() {
      let view;
      while (view = this.pluginViews.pop())
        if (view.destroy)
          view.destroy();
    }
    updatePluginViews(prevState) {
      if (!prevState || prevState.plugins != this.state.plugins || this.directPlugins != this.prevDirectPlugins) {
        this.prevDirectPlugins = this.directPlugins;
        this.destroyPluginViews();
        for (let i2 = 0; i2 < this.directPlugins.length; i2++) {
          let plugin = this.directPlugins[i2];
          if (plugin.spec.view)
            this.pluginViews.push(plugin.spec.view(this));
        }
        for (let i2 = 0; i2 < this.state.plugins.length; i2++) {
          let plugin = this.state.plugins[i2];
          if (plugin.spec.view)
            this.pluginViews.push(plugin.spec.view(this));
        }
      } else {
        for (let i2 = 0; i2 < this.pluginViews.length; i2++) {
          let pluginView = this.pluginViews[i2];
          if (pluginView.update)
            pluginView.update(this, prevState);
        }
      }
    }
    updateDraggedNode(dragging, prev) {
      let sel = dragging.node, found2 = -1;
      if (sel.from < this.state.doc.content.size && this.state.doc.nodeAt(sel.from) == sel.node) {
        found2 = sel.from;
      } else {
        let movedPos = sel.from + (this.state.doc.content.size - prev.doc.content.size);
        let moved = movedPos > 0 && movedPos < this.state.doc.content.size && this.state.doc.nodeAt(movedPos);
        if (moved == sel.node)
          found2 = movedPos;
      }
      this.dragging = new Dragging(dragging.slice, dragging.move, found2 < 0 ? void 0 : NodeSelection.create(this.state.doc, found2));
    }
    someProp(propName, f) {
      let prop = this._props && this._props[propName], value;
      if (prop != null && (value = f ? f(prop) : prop))
        return value;
      for (let i2 = 0; i2 < this.directPlugins.length; i2++) {
        let prop2 = this.directPlugins[i2].props[propName];
        if (prop2 != null && (value = f ? f(prop2) : prop2))
          return value;
      }
      let plugins = this.state.plugins;
      if (plugins)
        for (let i2 = 0; i2 < plugins.length; i2++) {
          let prop2 = plugins[i2].props[propName];
          if (prop2 != null && (value = f ? f(prop2) : prop2))
            return value;
        }
    }
    /**
    Query whether the view has focus.
    */
    hasFocus() {
      if (ie) {
        let node = this.root.activeElement;
        if (node == this.dom)
          return true;
        if (!node || !this.dom.contains(node))
          return false;
        while (node && this.dom != node && this.dom.contains(node)) {
          if (node.contentEditable == "false")
            return false;
          node = node.parentElement;
        }
        return true;
      }
      return this.root.activeElement == this.dom;
    }
    /**
    Focus the editor.
    */
    focus() {
      this.domObserver.stop();
      if (this.editable)
        focusPreventScroll(this.dom);
      selectionToDOM(this);
      this.domObserver.start();
    }
    /**
    Get the document root in which the editor exists. This will
    usually be the top-level `document`, but might be a [shadow
    DOM](https://developer.mozilla.org/en-US/docs/Web/Web_Components/Shadow_DOM)
    root if the editor is inside one.
    */
    get root() {
      let cached = this._root;
      if (cached == null)
        for (let search = this.dom.parentNode; search; search = search.parentNode) {
          if (search.nodeType == 9 || search.nodeType == 11 && search.host) {
            if (!search.getSelection)
              Object.getPrototypeOf(search).getSelection = () => search.ownerDocument.getSelection();
            return this._root = search;
          }
        }
      return cached || document;
    }
    /**
    When an existing editor view is moved to a new document or
    shadow tree, call this to make it recompute its root.
    */
    updateRoot() {
      this._root = null;
    }
    /**
    Given a pair of viewport coordinates, return the document
    position that corresponds to them. May return null if the given
    coordinates aren't inside of the editor. When an object is
    returned, its `pos` property is the position nearest to the
    coordinates, and its `inside` property holds the position of the
    inner node that the position falls inside of, or -1 if it is at
    the top level, not in any node.
    */
    posAtCoords(coords) {
      return posAtCoords(this, coords);
    }
    /**
    Returns the viewport rectangle at a given document position.
    `left` and `right` will be the same number, as this returns a
    flat cursor-ish rectangle. If the position is between two things
    that aren't directly adjacent, `side` determines which element
    is used. When < 0, the element before the position is used,
    otherwise the element after.
    */
    coordsAtPos(pos, side = 1) {
      return coordsAtPos(this, pos, side);
    }
    /**
    Find the DOM position that corresponds to the given document
    position. When `side` is negative, find the position as close as
    possible to the content before the position. When positive,
    prefer positions close to the content after the position. When
    zero, prefer as shallow a position as possible.
    
    Note that you should **not** mutate the editor's internal DOM,
    only inspect it (and even that is usually not necessary).
    */
    domAtPos(pos, side = 0) {
      return this.docView.domFromPos(pos, side);
    }
    /**
    Find the DOM node that represents the document node after the
    given position. May return `null` when the position doesn't point
    in front of a node or if the node is inside an opaque node view.
    
    This is intended to be able to call things like
    `getBoundingClientRect` on that DOM node. Do **not** mutate the
    editor DOM directly, or add styling this way, since that will be
    immediately overriden by the editor as it redraws the node.
    */
    nodeDOM(pos) {
      let desc = this.docView.descAt(pos);
      return desc ? desc.nodeDOM : null;
    }
    /**
    Find the document position that corresponds to a given DOM
    position. (Whenever possible, it is preferable to inspect the
    document structure directly, rather than poking around in the
    DOM, but sometimes—for example when interpreting an event
    target—you don't have a choice.)
    
    The `bias` parameter can be used to influence which side of a DOM
    node to use when the position is inside a leaf node.
    */
    posAtDOM(node, offset, bias = -1) {
      let pos = this.docView.posFromDOM(node, offset, bias);
      if (pos == null)
        throw new RangeError("DOM position not inside the editor");
      return pos;
    }
    /**
    Find out whether the selection is at the end of a textblock when
    moving in a given direction. When, for example, given `"left"`,
    it will return true if moving left from the current cursor
    position would leave that position's parent textblock. Will apply
    to the view's current state by default, but it is possible to
    pass a different state.
    */
    endOfTextblock(dir, state) {
      return endOfTextblock(this, state || this.state, dir);
    }
    /**
    Run the editor's paste logic with the given HTML string. The
    `event`, if given, will be passed to the
    [`handlePaste`](https://prosemirror.net/docs/ref/#view.EditorProps.handlePaste) hook.
    */
    pasteHTML(html, event) {
      return doPaste(this, "", html, false, event || new ClipboardEvent("paste"));
    }
    /**
    Run the editor's paste logic with the given plain-text input.
    */
    pasteText(text, event) {
      return doPaste(this, text, null, true, event || new ClipboardEvent("paste"));
    }
    /**
    Serialize the given slice as it would be if it was copied from
    this editor. Returns a DOM element that contains a
    representation of the slice as its children, a textual
    representation, and the transformed slice (which can be
    different from the given input due to hooks like
    [`transformCopied`](https://prosemirror.net/docs/ref/#view.EditorProps.transformCopied)).
    */
    serializeForClipboard(slice2) {
      return serializeForClipboard(this, slice2);
    }
    /**
    Removes the editor from the DOM and destroys all [node
    views](https://prosemirror.net/docs/ref/#view.NodeView).
    */
    destroy() {
      if (!this.docView)
        return;
      destroyInput(this);
      this.destroyPluginViews();
      if (this.mounted) {
        this.docView.update(this.state.doc, [], viewDecorations(this), this);
        this.dom.textContent = "";
      } else if (this.dom.parentNode) {
        this.dom.parentNode.removeChild(this.dom);
      }
      this.docView.destroy();
      this.docView = null;
      clearReusedRange();
    }
    /**
    This is true when the view has been
    [destroyed](https://prosemirror.net/docs/ref/#view.EditorView.destroy) (and thus should not be
    used anymore).
    */
    get isDestroyed() {
      return this.docView == null;
    }
    /**
    Used for testing.
    */
    dispatchEvent(event) {
      return dispatchEvent(this, event);
    }
    /**
    @internal
    */
    domSelectionRange() {
      let sel = this.domSelection();
      if (!sel)
        return { focusNode: null, focusOffset: 0, anchorNode: null, anchorOffset: 0 };
      return safari && this.root.nodeType === 11 && deepActiveElement(this.dom.ownerDocument) == this.dom && safariShadowSelectionRange(this, sel) || sel;
    }
    /**
    @internal
    */
    domSelection() {
      return this.root.getSelection();
    }
  };
  EditorView.prototype.dispatch = function(tr) {
    let dispatchTransaction = this._props.dispatchTransaction;
    if (dispatchTransaction)
      dispatchTransaction.call(this, tr);
    else
      this.updateState(this.state.apply(tr));
  };
  function computeDocDeco(view) {
    let attrs = /* @__PURE__ */ Object.create(null);
    attrs.class = "ProseMirror";
    attrs.contenteditable = String(view.editable);
    view.someProp("attributes", (value) => {
      if (typeof value == "function")
        value = value(view.state);
      if (value)
        for (let attr in value) {
          if (attr == "class")
            attrs.class += " " + value[attr];
          else if (attr == "style")
            attrs.style = (attrs.style ? attrs.style + ";" : "") + value[attr];
          else if (!attrs[attr] && attr != "contenteditable" && attr != "nodeName")
            attrs[attr] = String(value[attr]);
        }
    });
    if (!attrs.translate)
      attrs.translate = "no";
    return [Decoration.node(0, view.state.doc.content.size, attrs)];
  }
  function updateCursorWrapper(view) {
    if (view.markCursor) {
      let dom = document.createElement("img");
      dom.className = "ProseMirror-separator";
      dom.setAttribute("mark-placeholder", "true");
      dom.setAttribute("alt", "");
      view.cursorWrapper = { dom, deco: Decoration.widget(view.state.selection.from, dom, { raw: true, marks: view.markCursor }) };
    } else {
      view.cursorWrapper = null;
    }
  }
  function getEditable(view) {
    return !view.someProp("editable", (value) => value(view.state) === false);
  }
  function selectionContextChanged(sel1, sel2) {
    let depth = Math.min(sel1.$anchor.sharedDepth(sel1.head), sel2.$anchor.sharedDepth(sel2.head));
    return sel1.$anchor.start(depth) != sel2.$anchor.start(depth);
  }
  function buildNodeViews(view) {
    let result = /* @__PURE__ */ Object.create(null);
    function add(obj) {
      for (let prop in obj)
        if (!Object.prototype.hasOwnProperty.call(result, prop))
          result[prop] = obj[prop];
    }
    view.someProp("nodeViews", add);
    view.someProp("markViews", add);
    return result;
  }
  function changedNodeViews(a, b) {
    let nA = 0, nB = 0;
    for (let prop in a) {
      if (a[prop] != b[prop])
        return true;
      nA++;
    }
    for (let _ in b)
      nB++;
    return nA != nB;
  }
  function checkStateComponent(plugin) {
    if (plugin.spec.state || plugin.spec.filterTransaction || plugin.spec.appendTransaction)
      throw new RangeError("Plugins passed directly to the view must not have a state component");
  }

  // node_modules/rope-sequence/dist/index.js
  var GOOD_LEAF_SIZE = 200;
  var RopeSequence = function RopeSequence2() {
  };
  RopeSequence.prototype.append = function append(other) {
    if (!other.length) {
      return this;
    }
    other = RopeSequence.from(other);
    return !this.length && other || other.length < GOOD_LEAF_SIZE && this.leafAppend(other) || this.length < GOOD_LEAF_SIZE && other.leafPrepend(this) || this.appendInner(other);
  };
  RopeSequence.prototype.prepend = function prepend(other) {
    if (!other.length) {
      return this;
    }
    return RopeSequence.from(other).append(this);
  };
  RopeSequence.prototype.appendInner = function appendInner(other) {
    return new Append(this, other);
  };
  RopeSequence.prototype.slice = function slice(from2, to) {
    if (from2 === void 0) from2 = 0;
    if (to === void 0) to = this.length;
    if (from2 >= to) {
      return RopeSequence.empty;
    }
    return this.sliceInner(Math.max(0, from2), Math.min(this.length, to));
  };
  RopeSequence.prototype.get = function get(i2) {
    if (i2 < 0 || i2 >= this.length) {
      return void 0;
    }
    return this.getInner(i2);
  };
  RopeSequence.prototype.forEach = function forEach(f, from2, to) {
    if (from2 === void 0) from2 = 0;
    if (to === void 0) to = this.length;
    if (from2 <= to) {
      this.forEachInner(f, from2, to, 0);
    } else {
      this.forEachInvertedInner(f, from2, to, 0);
    }
  };
  RopeSequence.prototype.map = function map(f, from2, to) {
    if (from2 === void 0) from2 = 0;
    if (to === void 0) to = this.length;
    var result = [];
    this.forEach(function(elt, i2) {
      return result.push(f(elt, i2));
    }, from2, to);
    return result;
  };
  RopeSequence.from = function from(values) {
    if (values instanceof RopeSequence) {
      return values;
    }
    return values && values.length ? new Leaf(values) : RopeSequence.empty;
  };
  var Leaf = /* @__PURE__ */ (function(RopeSequence3) {
    function Leaf2(values) {
      RopeSequence3.call(this);
      this.values = values;
    }
    if (RopeSequence3) Leaf2.__proto__ = RopeSequence3;
    Leaf2.prototype = Object.create(RopeSequence3 && RopeSequence3.prototype);
    Leaf2.prototype.constructor = Leaf2;
    var prototypeAccessors = { length: { configurable: true }, depth: { configurable: true } };
    Leaf2.prototype.flatten = function flatten() {
      return this.values;
    };
    Leaf2.prototype.sliceInner = function sliceInner(from2, to) {
      if (from2 == 0 && to == this.length) {
        return this;
      }
      return new Leaf2(this.values.slice(from2, to));
    };
    Leaf2.prototype.getInner = function getInner(i2) {
      return this.values[i2];
    };
    Leaf2.prototype.forEachInner = function forEachInner(f, from2, to, start) {
      for (var i2 = from2; i2 < to; i2++) {
        if (f(this.values[i2], start + i2) === false) {
          return false;
        }
      }
    };
    Leaf2.prototype.forEachInvertedInner = function forEachInvertedInner(f, from2, to, start) {
      for (var i2 = from2 - 1; i2 >= to; i2--) {
        if (f(this.values[i2], start + i2) === false) {
          return false;
        }
      }
    };
    Leaf2.prototype.leafAppend = function leafAppend(other) {
      if (this.length + other.length <= GOOD_LEAF_SIZE) {
        return new Leaf2(this.values.concat(other.flatten()));
      }
    };
    Leaf2.prototype.leafPrepend = function leafPrepend(other) {
      if (this.length + other.length <= GOOD_LEAF_SIZE) {
        return new Leaf2(other.flatten().concat(this.values));
      }
    };
    prototypeAccessors.length.get = function() {
      return this.values.length;
    };
    prototypeAccessors.depth.get = function() {
      return 0;
    };
    Object.defineProperties(Leaf2.prototype, prototypeAccessors);
    return Leaf2;
  })(RopeSequence);
  RopeSequence.empty = new Leaf([]);
  var Append = /* @__PURE__ */ (function(RopeSequence3) {
    function Append2(left, right) {
      RopeSequence3.call(this);
      this.left = left;
      this.right = right;
      this.length = left.length + right.length;
      this.depth = Math.max(left.depth, right.depth) + 1;
    }
    if (RopeSequence3) Append2.__proto__ = RopeSequence3;
    Append2.prototype = Object.create(RopeSequence3 && RopeSequence3.prototype);
    Append2.prototype.constructor = Append2;
    Append2.prototype.flatten = function flatten() {
      return this.left.flatten().concat(this.right.flatten());
    };
    Append2.prototype.getInner = function getInner(i2) {
      return i2 < this.left.length ? this.left.get(i2) : this.right.get(i2 - this.left.length);
    };
    Append2.prototype.forEachInner = function forEachInner(f, from2, to, start) {
      var leftLen = this.left.length;
      if (from2 < leftLen && this.left.forEachInner(f, from2, Math.min(to, leftLen), start) === false) {
        return false;
      }
      if (to > leftLen && this.right.forEachInner(f, Math.max(from2 - leftLen, 0), Math.min(this.length, to) - leftLen, start + leftLen) === false) {
        return false;
      }
    };
    Append2.prototype.forEachInvertedInner = function forEachInvertedInner(f, from2, to, start) {
      var leftLen = this.left.length;
      if (from2 > leftLen && this.right.forEachInvertedInner(f, from2 - leftLen, Math.max(to, leftLen) - leftLen, start + leftLen) === false) {
        return false;
      }
      if (to < leftLen && this.left.forEachInvertedInner(f, Math.min(from2, leftLen), to, start) === false) {
        return false;
      }
    };
    Append2.prototype.sliceInner = function sliceInner(from2, to) {
      if (from2 == 0 && to == this.length) {
        return this;
      }
      var leftLen = this.left.length;
      if (to <= leftLen) {
        return this.left.slice(from2, to);
      }
      if (from2 >= leftLen) {
        return this.right.slice(from2 - leftLen, to - leftLen);
      }
      return this.left.slice(from2, leftLen).append(this.right.slice(0, to - leftLen));
    };
    Append2.prototype.leafAppend = function leafAppend(other) {
      var inner = this.right.leafAppend(other);
      if (inner) {
        return new Append2(this.left, inner);
      }
    };
    Append2.prototype.leafPrepend = function leafPrepend(other) {
      var inner = this.left.leafPrepend(other);
      if (inner) {
        return new Append2(inner, this.right);
      }
    };
    Append2.prototype.appendInner = function appendInner2(other) {
      if (this.left.depth >= Math.max(this.right.depth, other.depth) + 1) {
        return new Append2(this.left, new Append2(this.right, other));
      }
      return new Append2(this, other);
    };
    return Append2;
  })(RopeSequence);
  var dist_default2 = RopeSequence;

  // node_modules/prosemirror-history/dist/index.js
  var max_empty_items = 500;
  var Branch = class _Branch {
    constructor(items, eventCount) {
      this.items = items;
      this.eventCount = eventCount;
    }
    // Pop the latest event off the branch's history and apply it
    // to a document transform.
    popEvent(state, preserveItems) {
      if (this.eventCount == 0)
        return null;
      let end = this.items.length;
      for (; ; end--) {
        let next = this.items.get(end - 1);
        if (next.selection) {
          --end;
          break;
        }
      }
      let remap, mapFrom;
      if (preserveItems) {
        remap = this.remapping(end, this.items.length);
        mapFrom = remap.maps.length;
      }
      let transform = state.tr;
      let selection, remaining;
      let addAfter = [], addBefore = [];
      this.items.forEach((item, i2) => {
        if (!item.step) {
          if (!remap) {
            remap = this.remapping(end, i2 + 1);
            mapFrom = remap.maps.length;
          }
          mapFrom--;
          addBefore.push(item);
          return;
        }
        if (remap) {
          addBefore.push(new Item(item.map));
          let step = item.step.map(remap.slice(mapFrom)), map2;
          if (step && transform.maybeStep(step).doc) {
            map2 = transform.mapping.maps[transform.mapping.maps.length - 1];
            addAfter.push(new Item(map2, void 0, void 0, addAfter.length + addBefore.length));
          }
          mapFrom--;
          if (map2)
            remap.appendMap(map2, mapFrom);
        } else {
          transform.maybeStep(item.step);
        }
        if (item.selection) {
          selection = remap ? item.selection.map(remap.slice(mapFrom)) : item.selection;
          remaining = new _Branch(this.items.slice(0, end).append(addBefore.reverse().concat(addAfter)), this.eventCount - 1);
          return false;
        }
      }, this.items.length, 0);
      return { remaining, transform, selection };
    }
    // Create a new branch with the given transform added.
    addTransform(transform, selection, histOptions, preserveItems) {
      let newItems = [], eventCount = this.eventCount;
      let oldItems = this.items, lastItem = !preserveItems && oldItems.length ? oldItems.get(oldItems.length - 1) : null;
      for (let i2 = 0; i2 < transform.steps.length; i2++) {
        let step = transform.steps[i2].invert(transform.docs[i2]);
        let item = new Item(transform.mapping.maps[i2], step, selection), merged;
        if (merged = lastItem && lastItem.merge(item)) {
          item = merged;
          if (i2)
            newItems.pop();
          else
            oldItems = oldItems.slice(0, oldItems.length - 1);
        }
        newItems.push(item);
        if (selection) {
          eventCount++;
          selection = void 0;
        }
        if (!preserveItems)
          lastItem = item;
      }
      let overflow = eventCount - histOptions.depth;
      if (overflow > DEPTH_OVERFLOW) {
        oldItems = cutOffEvents(oldItems, overflow);
        eventCount -= overflow;
      }
      return new _Branch(oldItems.append(newItems), eventCount);
    }
    remapping(from2, to) {
      let maps = new Mapping();
      this.items.forEach((item, i2) => {
        let mirrorPos = item.mirrorOffset != null && i2 - item.mirrorOffset >= from2 ? maps.maps.length - item.mirrorOffset : void 0;
        maps.appendMap(item.map, mirrorPos);
      }, from2, to);
      return maps;
    }
    addMaps(array) {
      if (this.eventCount == 0)
        return this;
      return new _Branch(this.items.append(array.map((map2) => new Item(map2))), this.eventCount);
    }
    // When the collab module receives remote changes, the history has
    // to know about those, so that it can adjust the steps that were
    // rebased on top of the remote changes, and include the position
    // maps for the remote changes in its array of items.
    rebased(rebasedTransform, rebasedCount) {
      if (!this.eventCount)
        return this;
      let rebasedItems = [], start = Math.max(0, this.items.length - rebasedCount);
      let mapping = rebasedTransform.mapping;
      let newUntil = rebasedTransform.steps.length;
      let eventCount = this.eventCount;
      this.items.forEach((item) => {
        if (item.selection)
          eventCount--;
      }, start);
      let iRebased = rebasedCount;
      this.items.forEach((item) => {
        let pos = mapping.getMirror(--iRebased);
        if (pos == null)
          return;
        newUntil = Math.min(newUntil, pos);
        let map2 = mapping.maps[pos];
        if (item.step) {
          let step = rebasedTransform.steps[pos].invert(rebasedTransform.docs[pos]);
          let selection = item.selection && item.selection.map(mapping.slice(iRebased + 1, pos));
          if (selection)
            eventCount++;
          rebasedItems.push(new Item(map2, step, selection));
        } else {
          rebasedItems.push(new Item(map2));
        }
      }, start);
      let newMaps = [];
      for (let i2 = rebasedCount; i2 < newUntil; i2++)
        newMaps.push(new Item(mapping.maps[i2]));
      let items = this.items.slice(0, start).append(newMaps).append(rebasedItems);
      let branch = new _Branch(items, eventCount);
      if (branch.emptyItemCount() > max_empty_items)
        branch = branch.compress(this.items.length - rebasedItems.length);
      return branch;
    }
    emptyItemCount() {
      let count = 0;
      this.items.forEach((item) => {
        if (!item.step)
          count++;
      });
      return count;
    }
    // Compressing a branch means rewriting it to push the air (map-only
    // items) out. During collaboration, these naturally accumulate
    // because each remote change adds one. The `upto` argument is used
    // to ensure that only the items below a given level are compressed,
    // because `rebased` relies on a clean, untouched set of items in
    // order to associate old items with rebased steps.
    compress(upto = this.items.length) {
      let remap = this.remapping(0, upto), mapFrom = remap.maps.length;
      let items = [], events = 0;
      this.items.forEach((item, i2) => {
        if (i2 >= upto) {
          items.push(item);
          if (item.selection)
            events++;
        } else if (item.step) {
          let step = item.step.map(remap.slice(mapFrom)), map2 = step && step.getMap();
          mapFrom--;
          if (map2)
            remap.appendMap(map2, mapFrom);
          if (step) {
            let selection = item.selection && item.selection.map(remap.slice(mapFrom));
            if (selection)
              events++;
            let newItem = new Item(map2.invert(), step, selection), merged, last = items.length - 1;
            if (merged = items.length && items[last].merge(newItem))
              items[last] = merged;
            else
              items.push(newItem);
          }
        } else if (item.map) {
          mapFrom--;
        }
      }, this.items.length, 0);
      return new _Branch(dist_default2.from(items.reverse()), events);
    }
  };
  Branch.empty = new Branch(dist_default2.empty, 0);
  function cutOffEvents(items, n) {
    let cutPoint;
    items.forEach((item, i2) => {
      if (item.selection && n-- == 0) {
        cutPoint = i2;
        return false;
      }
    });
    return items.slice(cutPoint);
  }
  var Item = class _Item {
    constructor(map2, step, selection, mirrorOffset) {
      this.map = map2;
      this.step = step;
      this.selection = selection;
      this.mirrorOffset = mirrorOffset;
    }
    merge(other) {
      if (this.step && other.step && !other.selection) {
        let step = other.step.merge(this.step);
        if (step)
          return new _Item(step.getMap().invert(), step, this.selection);
      }
    }
  };
  var HistoryState = class {
    constructor(done, undone, prevRanges, prevTime, prevComposition) {
      this.done = done;
      this.undone = undone;
      this.prevRanges = prevRanges;
      this.prevTime = prevTime;
      this.prevComposition = prevComposition;
    }
  };
  var DEPTH_OVERFLOW = 20;
  function applyTransaction(history2, state, tr, options) {
    let historyTr = tr.getMeta(historyKey), rebased;
    if (historyTr)
      return historyTr.historyState;
    if (tr.getMeta(closeHistoryKey))
      history2 = new HistoryState(history2.done, history2.undone, null, 0, -1);
    let appended = tr.getMeta("appendedTransaction");
    if (tr.steps.length == 0) {
      return history2;
    } else if (appended && appended.getMeta(historyKey)) {
      if (appended.getMeta(historyKey).redo)
        return new HistoryState(history2.done.addTransform(tr, void 0, options, mustPreserveItems(state)), history2.undone, rangesFor(tr.mapping.maps), history2.prevTime, history2.prevComposition);
      else
        return new HistoryState(history2.done, history2.undone.addTransform(tr, void 0, options, mustPreserveItems(state)), null, history2.prevTime, history2.prevComposition);
    } else if (tr.getMeta("addToHistory") !== false && !(appended && appended.getMeta("addToHistory") === false)) {
      let composition = tr.getMeta("composition");
      let newGroup = history2.prevTime == 0 || !appended && history2.prevComposition != composition && (history2.prevTime < (tr.time || 0) - options.newGroupDelay || !isAdjacentTo(tr, history2.prevRanges));
      let prevRanges = appended ? mapRanges(history2.prevRanges, tr.mapping) : rangesFor(tr.mapping.maps);
      return new HistoryState(history2.done.addTransform(tr, newGroup ? state.selection.getBookmark() : void 0, options, mustPreserveItems(state)), Branch.empty, prevRanges, tr.time, composition == null ? history2.prevComposition : composition);
    } else if (rebased = tr.getMeta("rebased")) {
      return new HistoryState(history2.done.rebased(tr, rebased), history2.undone.rebased(tr, rebased), mapRanges(history2.prevRanges, tr.mapping), history2.prevTime, history2.prevComposition);
    } else {
      return new HistoryState(history2.done.addMaps(tr.mapping.maps), history2.undone.addMaps(tr.mapping.maps), mapRanges(history2.prevRanges, tr.mapping), history2.prevTime, history2.prevComposition);
    }
  }
  function isAdjacentTo(transform, prevRanges) {
    if (!prevRanges)
      return false;
    if (!transform.docChanged)
      return true;
    let adjacent = false;
    transform.mapping.maps[0].forEach((start, end) => {
      for (let i2 = 0; i2 < prevRanges.length; i2 += 2)
        if (start <= prevRanges[i2 + 1] && end >= prevRanges[i2])
          adjacent = true;
    });
    return adjacent;
  }
  function rangesFor(maps) {
    let result = [];
    for (let i2 = maps.length - 1; i2 >= 0 && result.length == 0; i2--)
      maps[i2].forEach((_from, _to, from2, to) => result.push(from2, to));
    return result;
  }
  function mapRanges(ranges, mapping) {
    if (!ranges)
      return null;
    let result = [];
    for (let i2 = 0; i2 < ranges.length; i2 += 2) {
      let from2 = mapping.map(ranges[i2], 1), to = mapping.map(ranges[i2 + 1], -1);
      if (from2 <= to)
        result.push(from2, to);
    }
    return result;
  }
  function histTransaction(history2, state, redo2) {
    let preserveItems = mustPreserveItems(state);
    let histOptions = historyKey.get(state).spec.config;
    let pop = (redo2 ? history2.undone : history2.done).popEvent(state, preserveItems);
    if (!pop)
      return null;
    let selection = pop.selection.resolve(pop.transform.doc);
    let added = (redo2 ? history2.done : history2.undone).addTransform(pop.transform, state.selection.getBookmark(), histOptions, preserveItems);
    let newHist = new HistoryState(redo2 ? added : pop.remaining, redo2 ? pop.remaining : added, null, 0, -1);
    return pop.transform.setSelection(selection).setMeta(historyKey, { redo: redo2, historyState: newHist });
  }
  var cachedPreserveItems = false;
  var cachedPreserveItemsPlugins = null;
  function mustPreserveItems(state) {
    let plugins = state.plugins;
    if (cachedPreserveItemsPlugins != plugins) {
      cachedPreserveItems = false;
      cachedPreserveItemsPlugins = plugins;
      for (let i2 = 0; i2 < plugins.length; i2++)
        if (plugins[i2].spec.historyPreserveItems) {
          cachedPreserveItems = true;
          break;
        }
    }
    return cachedPreserveItems;
  }
  function closeHistory(tr) {
    return tr.setMeta(closeHistoryKey, true);
  }
  var historyKey = new PluginKey("history");
  var closeHistoryKey = new PluginKey("closeHistory");
  function history(config = {}) {
    config = {
      depth: config.depth || 100,
      newGroupDelay: config.newGroupDelay || 500
    };
    return new Plugin({
      key: historyKey,
      state: {
        init() {
          return new HistoryState(Branch.empty, Branch.empty, null, 0, -1);
        },
        apply(tr, hist, state) {
          return applyTransaction(hist, state, tr, config);
        }
      },
      config,
      props: {
        handleDOMEvents: {
          beforeinput(view, e) {
            let inputType = e.inputType;
            let command = inputType == "historyUndo" ? undo : inputType == "historyRedo" ? redo : null;
            if (!command || !view.editable)
              return false;
            e.preventDefault();
            return command(view.state, view.dispatch);
          }
        }
      }
    });
  }
  function buildCommand(redo2, scroll) {
    return (state, dispatch) => {
      let hist = historyKey.getState(state);
      if (!hist || (redo2 ? hist.undone : hist.done).eventCount == 0)
        return false;
      if (dispatch) {
        let tr = histTransaction(hist, state, redo2);
        if (tr)
          dispatch(scroll ? tr.scrollIntoView() : tr);
      }
      return true;
    };
  }
  var undo = buildCommand(false, true);
  var redo = buildCommand(true, true);
  var undoNoScroll = buildCommand(false, false);
  var redoNoScroll = buildCommand(true, false);

  // node_modules/prosemirror-dropcursor/dist/index.js
  function dropCursor(options = {}) {
    return new Plugin({
      view(editorView) {
        return new DropCursorView(editorView, options);
      }
    });
  }
  var DropCursorView = class {
    constructor(editorView, options) {
      var _a;
      this.editorView = editorView;
      this.cursorPos = null;
      this.element = null;
      this.timeout = -1;
      this.width = (_a = options.width) !== null && _a !== void 0 ? _a : 1;
      this.color = options.color === false ? void 0 : options.color || "black";
      this.class = options.class;
      this.handlers = ["dragover", "dragend", "drop", "dragleave"].map((name) => {
        let handler = (e) => {
          this[name](e);
        };
        editorView.dom.addEventListener(name, handler);
        return { name, handler };
      });
    }
    destroy() {
      this.handlers.forEach(({ name, handler }) => this.editorView.dom.removeEventListener(name, handler));
    }
    update(editorView, prevState) {
      if (this.cursorPos != null && prevState.doc != editorView.state.doc) {
        if (this.cursorPos > editorView.state.doc.content.size)
          this.setCursor(null);
        else
          this.updateOverlay();
      }
    }
    setCursor(pos) {
      if (pos == this.cursorPos)
        return;
      this.cursorPos = pos;
      if (pos == null) {
        this.element.parentNode.removeChild(this.element);
        this.element = null;
      } else {
        this.updateOverlay();
      }
    }
    updateOverlay() {
      let $pos = this.editorView.state.doc.resolve(this.cursorPos);
      let isBlock = !$pos.parent.inlineContent, rect;
      let editorDOM = this.editorView.dom, editorRect = editorDOM.getBoundingClientRect();
      let scaleX = editorRect.width / editorDOM.offsetWidth, scaleY = editorRect.height / editorDOM.offsetHeight;
      if (isBlock) {
        let before = $pos.nodeBefore, after = $pos.nodeAfter;
        if (before || after) {
          let node = this.editorView.nodeDOM(this.cursorPos - (before ? before.nodeSize : 0));
          if (node) {
            let nodeRect = node.getBoundingClientRect();
            let top = before ? nodeRect.bottom : nodeRect.top;
            if (before && after)
              top = (top + this.editorView.nodeDOM(this.cursorPos).getBoundingClientRect().top) / 2;
            let halfWidth = this.width / 2 * scaleY;
            rect = { left: nodeRect.left, right: nodeRect.right, top: top - halfWidth, bottom: top + halfWidth };
          }
        }
      }
      if (!rect) {
        let coords = this.editorView.coordsAtPos(this.cursorPos);
        let halfWidth = this.width / 2 * scaleX;
        rect = { left: coords.left - halfWidth, right: coords.left + halfWidth, top: coords.top, bottom: coords.bottom };
      }
      let parent = this.editorView.dom.offsetParent;
      if (!this.element) {
        this.element = parent.appendChild(document.createElement("div"));
        if (this.class)
          this.element.className = this.class;
        this.element.style.cssText = "position: absolute; z-index: 50; pointer-events: none;";
        if (this.color) {
          this.element.style.backgroundColor = this.color;
        }
      }
      this.element.classList.toggle("prosemirror-dropcursor-block", isBlock);
      this.element.classList.toggle("prosemirror-dropcursor-inline", !isBlock);
      let parentLeft, parentTop;
      if (!parent || parent == document.body && getComputedStyle(parent).position == "static") {
        parentLeft = -pageXOffset;
        parentTop = -pageYOffset;
      } else {
        let rect2 = parent.getBoundingClientRect();
        let parentScaleX = rect2.width / parent.offsetWidth, parentScaleY = rect2.height / parent.offsetHeight;
        parentLeft = rect2.left - parent.scrollLeft * parentScaleX;
        parentTop = rect2.top - parent.scrollTop * parentScaleY;
      }
      this.element.style.left = (rect.left - parentLeft) / scaleX + "px";
      this.element.style.top = (rect.top - parentTop) / scaleY + "px";
      this.element.style.width = (rect.right - rect.left) / scaleX + "px";
      this.element.style.height = (rect.bottom - rect.top) / scaleY + "px";
    }
    scheduleRemoval(timeout) {
      clearTimeout(this.timeout);
      this.timeout = setTimeout(() => this.setCursor(null), timeout);
    }
    dragover(event) {
      if (!this.editorView.editable)
        return;
      let pos = this.editorView.posAtCoords({ left: event.clientX, top: event.clientY });
      let node = pos && pos.inside >= 0 && this.editorView.state.doc.nodeAt(pos.inside);
      let disableDropCursor = node && node.type.spec.disableDropCursor;
      let disabled = typeof disableDropCursor == "function" ? disableDropCursor(this.editorView, pos, event) : disableDropCursor;
      if (pos && !disabled) {
        let target = pos.pos;
        if (this.editorView.dragging && this.editorView.dragging.slice) {
          let point = dropPoint(this.editorView.state.doc, target, this.editorView.dragging.slice);
          if (point != null)
            target = point;
        }
        this.setCursor(target);
        this.scheduleRemoval(5e3);
      }
    }
    dragend() {
      this.scheduleRemoval(20);
    }
    drop() {
      this.scheduleRemoval(20);
    }
    dragleave(event) {
      if (!this.editorView.dom.contains(event.relatedTarget))
        this.setCursor(null);
    }
  };

  // node_modules/w3c-keyname/index.js
  var base = {
    8: "Backspace",
    9: "Tab",
    10: "Enter",
    12: "NumLock",
    13: "Enter",
    16: "Shift",
    17: "Control",
    18: "Alt",
    20: "CapsLock",
    27: "Escape",
    32: " ",
    33: "PageUp",
    34: "PageDown",
    35: "End",
    36: "Home",
    37: "ArrowLeft",
    38: "ArrowUp",
    39: "ArrowRight",
    40: "ArrowDown",
    44: "PrintScreen",
    45: "Insert",
    46: "Delete",
    59: ";",
    61: "=",
    91: "Meta",
    92: "Meta",
    106: "*",
    107: "+",
    108: ",",
    109: "-",
    110: ".",
    111: "/",
    144: "NumLock",
    145: "ScrollLock",
    160: "Shift",
    161: "Shift",
    162: "Control",
    163: "Control",
    164: "Alt",
    165: "Alt",
    173: "-",
    186: ";",
    187: "=",
    188: ",",
    189: "-",
    190: ".",
    191: "/",
    192: "`",
    219: "[",
    220: "\\",
    221: "]",
    222: "'"
  };
  var shift = {
    48: ")",
    49: "!",
    50: "@",
    51: "#",
    52: "$",
    53: "%",
    54: "^",
    55: "&",
    56: "*",
    57: "(",
    59: ":",
    61: "+",
    173: "_",
    186: ":",
    187: "+",
    188: "<",
    189: "_",
    190: ">",
    191: "?",
    192: "~",
    219: "{",
    220: "|",
    221: "}",
    222: '"'
  };
  var mac2 = typeof navigator != "undefined" && /Mac/.test(navigator.platform);
  var ie2 = typeof navigator != "undefined" && /MSIE \d|Trident\/(?:[7-9]|\d{2,})\..*rv:(\d+)/.exec(navigator.userAgent);
  for (i = 0; i < 10; i++) base[48 + i] = base[96 + i] = String(i);
  var i;
  for (i = 1; i <= 24; i++) base[i + 111] = "F" + i;
  var i;
  for (i = 65; i <= 90; i++) {
    base[i] = String.fromCharCode(i + 32);
    shift[i] = String.fromCharCode(i);
  }
  var i;
  for (code in base) if (!shift.hasOwnProperty(code)) shift[code] = base[code];
  var code;
  function keyName(event) {
    var ignoreKey = mac2 && event.metaKey && event.shiftKey && !event.ctrlKey && !event.altKey || ie2 && event.shiftKey && event.key && event.key.length == 1 || event.key == "Unidentified";
    var name = !ignoreKey && event.key || (event.shiftKey ? shift : base)[event.keyCode] || event.key || "Unidentified";
    if (name == "Esc") name = "Escape";
    if (name == "Del") name = "Delete";
    if (name == "Left") name = "ArrowLeft";
    if (name == "Up") name = "ArrowUp";
    if (name == "Right") name = "ArrowRight";
    if (name == "Down") name = "ArrowDown";
    return name;
  }

  // node_modules/prosemirror-keymap/dist/index.js
  var mac3 = typeof navigator != "undefined" && /Mac|iP(hone|[oa]d)/.test(navigator.platform);
  var windows2 = typeof navigator != "undefined" && /Win/.test(navigator.platform);
  function normalizeKeyName(name) {
    let parts = name.split(/-(?!$)/), result = parts[parts.length - 1];
    if (result == "Space")
      result = " ";
    let alt, ctrl, shift2, meta;
    for (let i2 = 0; i2 < parts.length - 1; i2++) {
      let mod = parts[i2];
      if (/^(cmd|meta|m)$/i.test(mod))
        meta = true;
      else if (/^a(lt)?$/i.test(mod))
        alt = true;
      else if (/^(c|ctrl|control)$/i.test(mod))
        ctrl = true;
      else if (/^s(hift)?$/i.test(mod))
        shift2 = true;
      else if (/^mod$/i.test(mod)) {
        if (mac3)
          meta = true;
        else
          ctrl = true;
      } else
        throw new Error("Unrecognized modifier name: " + mod);
    }
    if (alt)
      result = "Alt-" + result;
    if (ctrl)
      result = "Ctrl-" + result;
    if (meta)
      result = "Meta-" + result;
    if (shift2)
      result = "Shift-" + result;
    return result;
  }
  function normalize(map2) {
    let copy2 = /* @__PURE__ */ Object.create(null);
    for (let prop in map2)
      copy2[normalizeKeyName(prop)] = map2[prop];
    return copy2;
  }
  function modifiers(name, event, shift2 = true) {
    if (event.altKey)
      name = "Alt-" + name;
    if (event.ctrlKey)
      name = "Ctrl-" + name;
    if (event.metaKey)
      name = "Meta-" + name;
    if (shift2 && event.shiftKey)
      name = "Shift-" + name;
    return name;
  }
  function keymap(bindings) {
    return new Plugin({ props: { handleKeyDown: keydownHandler(bindings) } });
  }
  function keydownHandler(bindings) {
    let map2 = normalize(bindings);
    return function(view, event) {
      let name = keyName(event), baseName, direct = map2[modifiers(name, event)];
      if (direct && direct(view.state, view.dispatch, view))
        return true;
      if (name.length == 1 && name != " ") {
        if (event.shiftKey) {
          let noShift = map2[modifiers(name, event, false)];
          if (noShift && noShift(view.state, view.dispatch, view))
            return true;
        }
        if ((event.altKey || event.metaKey || event.ctrlKey) && // Ctrl-Alt may be used for AltGr on Windows
        !(windows2 && event.ctrlKey && event.altKey) && (baseName = base[event.keyCode]) && baseName != name) {
          let fromCode = map2[modifiers(baseName, event)];
          if (fromCode && fromCode(view.state, view.dispatch, view))
            return true;
        }
      }
      return false;
    };
  }

  // node_modules/prosemirror-gapcursor/dist/index.js
  var GapCursor = class _GapCursor extends Selection {
    /**
    Create a gap cursor.
    */
    constructor($pos) {
      super($pos, $pos);
    }
    map(doc3, mapping) {
      let $pos = doc3.resolve(mapping.map(this.head));
      return _GapCursor.valid($pos) ? new _GapCursor($pos) : Selection.near($pos);
    }
    content() {
      return Slice.empty;
    }
    eq(other) {
      return other instanceof _GapCursor && other.head == this.head;
    }
    toJSON() {
      return { type: "gapcursor", pos: this.head };
    }
    /**
    @internal
    */
    static fromJSON(doc3, json) {
      if (typeof json.pos != "number")
        throw new RangeError("Invalid input for GapCursor.fromJSON");
      return new _GapCursor(doc3.resolve(json.pos));
    }
    /**
    @internal
    */
    getBookmark() {
      return new GapBookmark(this.anchor);
    }
    /**
    @internal
    */
    static valid($pos) {
      let parent = $pos.parent;
      if (parent.inlineContent || !closedBefore($pos) || !closedAfter($pos))
        return false;
      let override = parent.type.spec.allowGapCursor;
      if (override != null)
        return override;
      let deflt = parent.contentMatchAt($pos.index()).defaultType;
      return deflt && deflt.isTextblock;
    }
    /**
    @internal
    */
    static findGapCursorFrom($pos, dir, mustMove = false) {
      search: for (; ; ) {
        if (!mustMove && _GapCursor.valid($pos))
          return $pos;
        let pos = $pos.pos, next = null;
        for (let d = $pos.depth; ; d--) {
          let parent = $pos.node(d);
          if (dir > 0 ? $pos.indexAfter(d) < parent.childCount : $pos.index(d) > 0) {
            next = parent.child(dir > 0 ? $pos.indexAfter(d) : $pos.index(d) - 1);
            break;
          } else if (d == 0) {
            return null;
          }
          pos += dir;
          let $cur = $pos.doc.resolve(pos);
          if (_GapCursor.valid($cur))
            return $cur;
        }
        for (; ; ) {
          let inside = dir > 0 ? next.firstChild : next.lastChild;
          if (!inside) {
            if (next.isAtom && !next.isText && !NodeSelection.isSelectable(next)) {
              $pos = $pos.doc.resolve(pos + next.nodeSize * dir);
              mustMove = false;
              continue search;
            }
            break;
          }
          next = inside;
          pos += dir;
          let $cur = $pos.doc.resolve(pos);
          if (_GapCursor.valid($cur))
            return $cur;
        }
        return null;
      }
    }
  };
  GapCursor.prototype.visible = false;
  GapCursor.findFrom = GapCursor.findGapCursorFrom;
  Selection.jsonID("gapcursor", GapCursor);
  var GapBookmark = class _GapBookmark {
    constructor(pos) {
      this.pos = pos;
    }
    map(mapping) {
      return new _GapBookmark(mapping.map(this.pos));
    }
    resolve(doc3) {
      let $pos = doc3.resolve(this.pos);
      return GapCursor.valid($pos) ? new GapCursor($pos) : Selection.near($pos);
    }
  };
  function needsGap(type) {
    return type.isAtom || type.spec.isolating || type.spec.createGapCursor;
  }
  function closedBefore($pos) {
    for (let d = $pos.depth; d >= 0; d--) {
      let index = $pos.index(d), parent = $pos.node(d);
      if (index == 0) {
        if (parent.type.spec.isolating)
          return true;
        continue;
      }
      for (let before = parent.child(index - 1); ; before = before.lastChild) {
        if (before.childCount == 0 && !before.inlineContent || needsGap(before.type))
          return true;
        if (before.inlineContent)
          return false;
      }
    }
    return true;
  }
  function closedAfter($pos) {
    for (let d = $pos.depth; d >= 0; d--) {
      let index = $pos.indexAfter(d), parent = $pos.node(d);
      if (index == parent.childCount) {
        if (parent.type.spec.isolating)
          return true;
        continue;
      }
      for (let after = parent.child(index); ; after = after.firstChild) {
        if (after.childCount == 0 && !after.inlineContent || needsGap(after.type))
          return true;
        if (after.inlineContent)
          return false;
      }
    }
    return true;
  }
  function gapCursor() {
    return new Plugin({
      props: {
        decorations: drawGapCursor,
        createSelectionBetween(_view, $anchor, $head) {
          return $anchor.pos == $head.pos && GapCursor.valid($head) ? new GapCursor($head) : null;
        },
        handleClick,
        handleKeyDown,
        handleDOMEvents: { beforeinput }
      }
    });
  }
  var handleKeyDown = keydownHandler({
    "ArrowLeft": arrow("horiz", -1),
    "ArrowRight": arrow("horiz", 1),
    "ArrowUp": arrow("vert", -1),
    "ArrowDown": arrow("vert", 1)
  });
  function arrow(axis, dir) {
    const dirStr = axis == "vert" ? dir > 0 ? "down" : "up" : dir > 0 ? "right" : "left";
    return function(state, dispatch, view) {
      let sel = state.selection;
      let $start = dir > 0 ? sel.$to : sel.$from, mustMove = sel.empty;
      if (sel instanceof TextSelection) {
        if (!view.endOfTextblock(dirStr) || $start.depth == 0)
          return false;
        mustMove = false;
        $start = state.doc.resolve(dir > 0 ? $start.after() : $start.before());
      }
      let $found = GapCursor.findGapCursorFrom($start, dir, mustMove);
      if (!$found)
        return false;
      if (dispatch)
        dispatch(state.tr.setSelection(new GapCursor($found)));
      return true;
    };
  }
  function handleClick(view, pos, event) {
    if (!view || !view.editable)
      return false;
    let $pos = view.state.doc.resolve(pos);
    if (!GapCursor.valid($pos))
      return false;
    let clickPos = view.posAtCoords({ left: event.clientX, top: event.clientY });
    if (clickPos && clickPos.inside > -1 && NodeSelection.isSelectable(view.state.doc.nodeAt(clickPos.inside)))
      return false;
    view.dispatch(view.state.tr.setSelection(new GapCursor($pos)));
    return true;
  }
  function beforeinput(view, event) {
    if (event.inputType != "insertCompositionText" || !(view.state.selection instanceof GapCursor))
      return false;
    let { $from } = view.state.selection;
    let insert = $from.parent.contentMatchAt($from.index()).findWrapping(view.state.schema.nodes.text);
    if (!insert)
      return false;
    let frag = Fragment.empty;
    for (let i2 = insert.length - 1; i2 >= 0; i2--)
      frag = Fragment.from(insert[i2].createAndFill(null, frag));
    let tr = view.state.tr.replace($from.pos, $from.pos, new Slice(frag, 0, 0));
    tr.setSelection(TextSelection.near(tr.doc.resolve($from.pos + 1)));
    view.dispatch(tr);
    return false;
  }
  function drawGapCursor(state) {
    if (!(state.selection instanceof GapCursor))
      return null;
    let node = document.createElement("div");
    node.className = "ProseMirror-gapcursor";
    return DecorationSet.create(state.doc, [Decoration.widget(state.selection.head, node, { key: "gapcursor" })]);
  }

  // node_modules/prosemirror-tables/dist/index.js
  var readFromCache;
  var addToCache;
  if (typeof WeakMap != "undefined") {
    let cache = /* @__PURE__ */ new WeakMap();
    readFromCache = (key2) => cache.get(key2);
    addToCache = (key2, value) => {
      cache.set(key2, value);
      return value;
    };
  } else {
    const cache = [];
    const cacheSize = 10;
    let cachePos = 0;
    readFromCache = (key2) => {
      for (let i2 = 0; i2 < cache.length; i2 += 2) if (cache[i2] == key2) return cache[i2 + 1];
    };
    addToCache = (key2, value) => {
      if (cachePos == cacheSize) cachePos = 0;
      cache[cachePos++] = key2;
      return cache[cachePos++] = value;
    };
  }
  var TableMap = class {
    constructor(width, height, map2, problems) {
      this.width = width;
      this.height = height;
      this.map = map2;
      this.problems = problems;
    }
    findCell(pos) {
      for (let i2 = 0; i2 < this.map.length; i2++) {
        const curPos = this.map[i2];
        if (curPos != pos) continue;
        const left = i2 % this.width;
        const top = i2 / this.width | 0;
        let right = left + 1;
        let bottom = top + 1;
        for (let j = 1; right < this.width && this.map[i2 + j] == curPos; j++) right++;
        for (let j = 1; bottom < this.height && this.map[i2 + this.width * j] == curPos; j++) bottom++;
        return {
          left,
          top,
          right,
          bottom
        };
      }
      throw new RangeError(`No cell with offset ${pos} found`);
    }
    colCount(pos) {
      for (let i2 = 0; i2 < this.map.length; i2++) if (this.map[i2] == pos) return i2 % this.width;
      throw new RangeError(`No cell with offset ${pos} found`);
    }
    nextCell(pos, axis, dir) {
      const { left, right, top, bottom } = this.findCell(pos);
      if (axis == "horiz") {
        if (dir < 0 ? left == 0 : right == this.width) return null;
        return this.map[top * this.width + (dir < 0 ? left - 1 : right)];
      } else {
        if (dir < 0 ? top == 0 : bottom == this.height) return null;
        return this.map[left + this.width * (dir < 0 ? top - 1 : bottom)];
      }
    }
    rectBetween(a, b) {
      const { left: leftA, right: rightA, top: topA, bottom: bottomA } = this.findCell(a);
      const { left: leftB, right: rightB, top: topB, bottom: bottomB } = this.findCell(b);
      return {
        left: Math.min(leftA, leftB),
        top: Math.min(topA, topB),
        right: Math.max(rightA, rightB),
        bottom: Math.max(bottomA, bottomB)
      };
    }
    cellsInRect(rect) {
      const result = [];
      const seen = {};
      for (let row = rect.top; row < rect.bottom; row++) for (let col = rect.left; col < rect.right; col++) {
        const index = row * this.width + col;
        const pos = this.map[index];
        if (seen[pos]) continue;
        seen[pos] = true;
        if (col == rect.left && col && this.map[index - 1] == pos || row == rect.top && row && this.map[index - this.width] == pos) continue;
        result.push(pos);
      }
      return result;
    }
    positionAt(row, col, table) {
      for (let i2 = 0, rowStart = 0; ; i2++) {
        const rowEnd = rowStart + table.child(i2).nodeSize;
        if (i2 == row) {
          let index = col + row * this.width;
          const rowEndIndex = (row + 1) * this.width;
          while (index < rowEndIndex && this.map[index] < rowStart) index++;
          return index == rowEndIndex ? rowEnd - 1 : this.map[index];
        }
        rowStart = rowEnd;
      }
    }
    static get(table) {
      return readFromCache(table) || addToCache(table, computeMap(table));
    }
  };
  function computeMap(table) {
    if (table.type.spec.tableRole != "table") throw new RangeError("Not a table node: " + table.type.name);
    const width = findWidth(table), height = table.childCount;
    const map2 = [];
    let mapPos = 0;
    let problems = null;
    const colWidths = [];
    for (let i2 = 0, e = width * height; i2 < e; i2++) map2[i2] = 0;
    for (let row = 0, pos = 0; row < height; row++) {
      const rowNode = table.child(row);
      pos++;
      for (let i2 = 0; ; i2++) {
        while (mapPos < map2.length && map2[mapPos] != 0) mapPos++;
        if (i2 == rowNode.childCount) break;
        const cellNode = rowNode.child(i2);
        const { colspan, rowspan, colwidth } = cellNode.attrs;
        for (let h = 0; h < rowspan; h++) {
          if (h + row >= height) {
            (problems || (problems = [])).push({
              type: "overlong_rowspan",
              pos,
              n: rowspan - h
            });
            break;
          }
          const start = mapPos + h * width;
          for (let w = 0; w < colspan; w++) {
            if (map2[start + w] == 0) map2[start + w] = pos;
            else (problems || (problems = [])).push({
              type: "collision",
              row,
              pos,
              n: colspan - w
            });
            const colW = colwidth && colwidth[w];
            if (colW) {
              const widthIndex = (start + w) % width * 2, prev = colWidths[widthIndex];
              if (prev == null || prev != colW && colWidths[widthIndex + 1] == 1) {
                colWidths[widthIndex] = colW;
                colWidths[widthIndex + 1] = 1;
              } else if (prev == colW) colWidths[widthIndex + 1]++;
            }
          }
        }
        mapPos += colspan;
        pos += cellNode.nodeSize;
      }
      const expectedPos = (row + 1) * width;
      let missing = 0;
      while (mapPos < expectedPos) if (map2[mapPos++] == 0) missing++;
      if (missing) (problems || (problems = [])).push({
        type: "missing",
        row,
        n: missing
      });
      pos++;
    }
    if (width === 0 || height === 0) (problems || (problems = [])).push({ type: "zero_sized" });
    const tableMap = new TableMap(width, height, map2, problems);
    let badWidths = false;
    for (let i2 = 0; !badWidths && i2 < colWidths.length; i2 += 2) if (colWidths[i2] != null && colWidths[i2 + 1] < height) badWidths = true;
    if (badWidths) findBadColWidths(tableMap, colWidths, table);
    return tableMap;
  }
  function findWidth(table) {
    let width = -1;
    let hasRowSpan = false;
    for (let row = 0; row < table.childCount; row++) {
      const rowNode = table.child(row);
      let rowWidth = 0;
      if (hasRowSpan) for (let j = 0; j < row; j++) {
        const prevRow = table.child(j);
        for (let i2 = 0; i2 < prevRow.childCount; i2++) {
          const cell = prevRow.child(i2);
          if (j + cell.attrs.rowspan > row) rowWidth += cell.attrs.colspan;
        }
      }
      for (let i2 = 0; i2 < rowNode.childCount; i2++) {
        const cell = rowNode.child(i2);
        rowWidth += cell.attrs.colspan;
        if (cell.attrs.rowspan > 1) hasRowSpan = true;
      }
      if (width == -1) width = rowWidth;
      else if (width != rowWidth) width = Math.max(width, rowWidth);
    }
    return width;
  }
  function findBadColWidths(map2, colWidths, table) {
    if (!map2.problems) map2.problems = [];
    const seen = {};
    for (let i2 = 0; i2 < map2.map.length; i2++) {
      const pos = map2.map[i2];
      if (seen[pos]) continue;
      seen[pos] = true;
      const node = table.nodeAt(pos);
      if (!node) throw new RangeError(`No cell with offset ${pos} found`);
      let updated = null;
      const attrs = node.attrs;
      for (let j = 0; j < attrs.colspan; j++) {
        const colWidth = colWidths[(i2 + j) % map2.width * 2];
        if (colWidth != null && (!attrs.colwidth || attrs.colwidth[j] != colWidth)) (updated || (updated = freshColWidth(attrs)))[j] = colWidth;
      }
      if (updated) map2.problems.unshift({
        type: "colwidth mismatch",
        pos,
        colwidth: updated
      });
    }
  }
  function freshColWidth(attrs) {
    if (attrs.colwidth) return attrs.colwidth.slice();
    const result = [];
    for (let i2 = 0; i2 < attrs.colspan; i2++) result.push(0);
    return result;
  }
  function getCellAttrs(dom, extraAttrs) {
    if (typeof dom === "string") return {};
    const widthAttr = dom.getAttribute("data-colwidth");
    const widths = widthAttr && /^\d+(,\d+)*$/.test(widthAttr) ? widthAttr.split(",").map((s) => Number(s)) : null;
    const colspan = Number(dom.getAttribute("colspan") || 1);
    const result = {
      colspan,
      rowspan: Number(dom.getAttribute("rowspan") || 1),
      colwidth: widths && widths.length == colspan ? widths : null
    };
    for (const prop in extraAttrs) {
      const getter = extraAttrs[prop].getFromDOM;
      const value = getter && getter(dom);
      if (value != null) result[prop] = value;
    }
    return result;
  }
  function setCellAttrs(node, extraAttrs) {
    const attrs = {};
    if (node.attrs.colspan != 1) attrs.colspan = node.attrs.colspan;
    if (node.attrs.rowspan != 1) attrs.rowspan = node.attrs.rowspan;
    if (node.attrs.colwidth) attrs["data-colwidth"] = node.attrs.colwidth.join(",");
    for (const prop in extraAttrs) {
      const setter = extraAttrs[prop].setDOMAttr;
      if (setter) setter(node.attrs[prop], attrs);
    }
    return attrs;
  }
  function validateColwidth(value) {
    if (value === null) return;
    if (!Array.isArray(value)) throw new TypeError("colwidth must be null or an array");
    for (const item of value) if (typeof item !== "number") throw new TypeError("colwidth must be null or an array of numbers");
  }
  function tableNodes(options) {
    const extraAttrs = options.cellAttributes || {};
    const cellAttrs = {
      colspan: {
        default: 1,
        validate: "number"
      },
      rowspan: {
        default: 1,
        validate: "number"
      },
      colwidth: {
        default: null,
        validate: validateColwidth
      }
    };
    for (const prop in extraAttrs) cellAttrs[prop] = {
      default: extraAttrs[prop].default,
      validate: extraAttrs[prop].validate
    };
    return {
      table: {
        content: "table_row+",
        tableRole: "table",
        isolating: true,
        group: options.tableGroup,
        parseDOM: [{ tag: "table" }],
        toDOM() {
          return ["table", ["tbody", 0]];
        }
      },
      table_row: {
        content: "(table_cell | table_header)*",
        tableRole: "row",
        parseDOM: [{ tag: "tr" }],
        toDOM() {
          return ["tr", 0];
        }
      },
      table_cell: {
        content: options.cellContent,
        attrs: cellAttrs,
        tableRole: "cell",
        isolating: true,
        parseDOM: [{
          tag: "td",
          getAttrs: (dom) => getCellAttrs(dom, extraAttrs)
        }],
        toDOM(node) {
          return [
            "td",
            setCellAttrs(node, extraAttrs),
            0
          ];
        }
      },
      table_header: {
        content: options.cellContent,
        attrs: cellAttrs,
        tableRole: "header_cell",
        isolating: true,
        parseDOM: [{
          tag: "th",
          getAttrs: (dom) => getCellAttrs(dom, extraAttrs)
        }],
        toDOM(node) {
          return [
            "th",
            setCellAttrs(node, extraAttrs),
            0
          ];
        }
      }
    };
  }
  function tableNodeTypes(schema2) {
    let result = schema2.cached.tableNodeTypes;
    if (!result) {
      result = schema2.cached.tableNodeTypes = {};
      for (const name in schema2.nodes) {
        const type = schema2.nodes[name], role = type.spec.tableRole;
        if (role) result[role] = type;
      }
    }
    return result;
  }
  var tableEditingKey = new PluginKey("selectingCells");
  function cellAround($pos) {
    for (let d = $pos.depth - 1; d > 0; d--) if ($pos.node(d).type.spec.tableRole == "row") return $pos.node(0).resolve($pos.before(d + 1));
    return null;
  }
  function cellWrapping($pos) {
    for (let d = $pos.depth; d > 0; d--) {
      const role = $pos.node(d).type.spec.tableRole;
      if (role === "cell" || role === "header_cell") return $pos.node(d);
    }
    return null;
  }
  function isInTable(state) {
    const $head = state.selection.$head;
    for (let d = $head.depth; d > 0; d--) if ($head.node(d).type.spec.tableRole == "row") return true;
    return false;
  }
  function selectionCell(state) {
    const sel = state.selection;
    if ("$anchorCell" in sel && sel.$anchorCell) return sel.$anchorCell.pos > sel.$headCell.pos ? sel.$anchorCell : sel.$headCell;
    else if ("node" in sel && sel.node && sel.node.type.spec.tableRole == "cell") return sel.$anchor;
    const $cell = cellAround(sel.$head) || cellNear(sel.$head);
    if ($cell) return $cell;
    throw new RangeError(`No cell found around position ${sel.head}`);
  }
  function cellNear($pos) {
    for (let after = $pos.nodeAfter, pos = $pos.pos; after; after = after.firstChild, pos++) {
      const role = after.type.spec.tableRole;
      if (role == "cell" || role == "header_cell") return $pos.doc.resolve(pos);
    }
    for (let before = $pos.nodeBefore, pos = $pos.pos; before; before = before.lastChild, pos--) {
      const role = before.type.spec.tableRole;
      if (role == "cell" || role == "header_cell") return $pos.doc.resolve(pos - before.nodeSize);
    }
  }
  function pointsAtCell($pos) {
    return $pos.parent.type.spec.tableRole == "row" && !!$pos.nodeAfter;
  }
  function moveCellForward($pos) {
    return $pos.node(0).resolve($pos.pos + $pos.nodeAfter.nodeSize);
  }
  function inSameTable($cellA, $cellB) {
    return $cellA.depth == $cellB.depth && $cellA.pos >= $cellB.start(-1) && $cellA.pos <= $cellB.end(-1);
  }
  function nextCell($pos, axis, dir) {
    const table = $pos.node(-1);
    const map2 = TableMap.get(table);
    const tableStart = $pos.start(-1);
    const moved = map2.nextCell($pos.pos - tableStart, axis, dir);
    return moved == null ? null : $pos.node(0).resolve(tableStart + moved);
  }
  function removeColSpan(attrs, pos, n = 1) {
    const result = __spreadProps(__spreadValues({}, attrs), {
      colspan: attrs.colspan - n
    });
    if (result.colwidth) {
      result.colwidth = result.colwidth.slice();
      result.colwidth.splice(pos, n);
      if (!result.colwidth.some((w) => w > 0)) result.colwidth = null;
    }
    return result;
  }
  function addColSpan(attrs, pos, n = 1) {
    const result = __spreadProps(__spreadValues({}, attrs), {
      colspan: attrs.colspan + n
    });
    if (result.colwidth) {
      result.colwidth = result.colwidth.slice();
      for (let i2 = 0; i2 < n; i2++) result.colwidth.splice(pos, 0, 0);
    }
    return result;
  }
  function columnIsHeader(map2, table, col) {
    const headerCell = tableNodeTypes(table.type.schema).header_cell;
    for (let row = 0; row < map2.height; row++) if (table.nodeAt(map2.map[col + row * map2.width]).type != headerCell) return false;
    return true;
  }
  var CellSelection = class CellSelection2 extends Selection {
    constructor($anchorCell, $headCell = $anchorCell) {
      const table = $anchorCell.node(-1);
      const map2 = TableMap.get(table);
      const tableStart = $anchorCell.start(-1);
      const rect = map2.rectBetween($anchorCell.pos - tableStart, $headCell.pos - tableStart);
      const doc3 = $anchorCell.node(0);
      const cells = map2.cellsInRect(rect).filter((p) => p != $headCell.pos - tableStart);
      cells.unshift($headCell.pos - tableStart);
      const ranges = cells.map((pos) => {
        const cell = table.nodeAt(pos);
        if (!cell) throw new RangeError(`No cell with offset ${pos} found`);
        const from2 = tableStart + pos + 1;
        return new SelectionRange(doc3.resolve(from2), doc3.resolve(from2 + cell.content.size));
      });
      super(ranges[0].$from, ranges[0].$to, ranges);
      this.$anchorCell = $anchorCell;
      this.$headCell = $headCell;
    }
    map(doc3, mapping) {
      const $anchorCell = doc3.resolve(mapping.map(this.$anchorCell.pos));
      const $headCell = doc3.resolve(mapping.map(this.$headCell.pos));
      if (pointsAtCell($anchorCell) && pointsAtCell($headCell) && inSameTable($anchorCell, $headCell)) {
        const tableChanged = this.$anchorCell.node(-1) != $anchorCell.node(-1);
        if (tableChanged && this.isRowSelection()) return CellSelection2.rowSelection($anchorCell, $headCell);
        else if (tableChanged && this.isColSelection()) return CellSelection2.colSelection($anchorCell, $headCell);
        else return new CellSelection2($anchorCell, $headCell);
      }
      return TextSelection.between($anchorCell, $headCell);
    }
    content() {
      const table = this.$anchorCell.node(-1);
      const map2 = TableMap.get(table);
      const tableStart = this.$anchorCell.start(-1);
      const rect = map2.rectBetween(this.$anchorCell.pos - tableStart, this.$headCell.pos - tableStart);
      const seen = {};
      const rows = [];
      for (let row = rect.top; row < rect.bottom; row++) {
        const rowContent = [];
        for (let index = row * map2.width + rect.left, col = rect.left; col < rect.right; col++, index++) {
          const pos = map2.map[index];
          if (seen[pos]) continue;
          seen[pos] = true;
          const cellRect = map2.findCell(pos);
          let cell = table.nodeAt(pos);
          if (!cell) throw new RangeError(`No cell with offset ${pos} found`);
          const extraLeft = rect.left - cellRect.left;
          const extraRight = cellRect.right - rect.right;
          if (extraLeft > 0 || extraRight > 0) {
            let attrs = cell.attrs;
            if (extraLeft > 0) attrs = removeColSpan(attrs, 0, extraLeft);
            if (extraRight > 0) attrs = removeColSpan(attrs, attrs.colspan - extraRight, extraRight);
            if (cellRect.left < rect.left) {
              cell = cell.type.createAndFill(attrs);
              if (!cell) throw new RangeError(`Could not create cell with attrs ${JSON.stringify(attrs)}`);
            } else cell = cell.type.create(attrs, cell.content);
          }
          if (cellRect.top < rect.top || cellRect.bottom > rect.bottom) {
            const attrs = __spreadProps(__spreadValues({}, cell.attrs), {
              rowspan: Math.min(cellRect.bottom, rect.bottom) - Math.max(cellRect.top, rect.top)
            });
            if (cellRect.top < rect.top) cell = cell.type.createAndFill(attrs);
            else cell = cell.type.create(attrs, cell.content);
          }
          rowContent.push(cell);
        }
        rows.push(table.child(row).copy(Fragment.from(rowContent)));
      }
      const fragment = this.isColSelection() && this.isRowSelection() ? table : rows;
      return new Slice(Fragment.from(fragment), 1, 1);
    }
    replace(tr, content = Slice.empty) {
      const mapFrom = tr.steps.length, ranges = this.ranges;
      for (let i2 = 0; i2 < ranges.length; i2++) {
        const { $from, $to } = ranges[i2], mapping = tr.mapping.slice(mapFrom);
        tr.replace(mapping.map($from.pos), mapping.map($to.pos), i2 ? Slice.empty : content);
      }
      const sel = Selection.findFrom(tr.doc.resolve(tr.mapping.slice(mapFrom).map(this.to)), -1);
      if (sel) tr.setSelection(sel);
    }
    replaceWith(tr, node) {
      this.replace(tr, new Slice(Fragment.from(node), 0, 0));
    }
    forEachCell(f) {
      const table = this.$anchorCell.node(-1);
      const map2 = TableMap.get(table);
      const tableStart = this.$anchorCell.start(-1);
      const cells = map2.cellsInRect(map2.rectBetween(this.$anchorCell.pos - tableStart, this.$headCell.pos - tableStart));
      for (let i2 = 0; i2 < cells.length; i2++) f(table.nodeAt(cells[i2]), tableStart + cells[i2]);
    }
    isColSelection() {
      const anchorTop = this.$anchorCell.index(-1);
      const headTop = this.$headCell.index(-1);
      if (Math.min(anchorTop, headTop) > 0) return false;
      const anchorBottom = anchorTop + this.$anchorCell.nodeAfter.attrs.rowspan;
      const headBottom = headTop + this.$headCell.nodeAfter.attrs.rowspan;
      return Math.max(anchorBottom, headBottom) == this.$headCell.node(-1).childCount;
    }
    static colSelection($anchorCell, $headCell = $anchorCell) {
      const table = $anchorCell.node(-1);
      const map2 = TableMap.get(table);
      const tableStart = $anchorCell.start(-1);
      const anchorRect = map2.findCell($anchorCell.pos - tableStart);
      const headRect = map2.findCell($headCell.pos - tableStart);
      const doc3 = $anchorCell.node(0);
      if (anchorRect.top <= headRect.top) {
        if (anchorRect.top > 0) $anchorCell = doc3.resolve(tableStart + map2.map[anchorRect.left]);
        if (headRect.bottom < map2.height) $headCell = doc3.resolve(tableStart + map2.map[map2.width * (map2.height - 1) + headRect.right - 1]);
      } else {
        if (headRect.top > 0) $headCell = doc3.resolve(tableStart + map2.map[headRect.left]);
        if (anchorRect.bottom < map2.height) $anchorCell = doc3.resolve(tableStart + map2.map[map2.width * (map2.height - 1) + anchorRect.right - 1]);
      }
      return new CellSelection2($anchorCell, $headCell);
    }
    isRowSelection() {
      const table = this.$anchorCell.node(-1);
      const map2 = TableMap.get(table);
      const tableStart = this.$anchorCell.start(-1);
      const anchorLeft = map2.colCount(this.$anchorCell.pos - tableStart);
      const headLeft = map2.colCount(this.$headCell.pos - tableStart);
      if (Math.min(anchorLeft, headLeft) > 0) return false;
      const anchorRight = anchorLeft + this.$anchorCell.nodeAfter.attrs.colspan;
      const headRight = headLeft + this.$headCell.nodeAfter.attrs.colspan;
      return Math.max(anchorRight, headRight) == map2.width;
    }
    eq(other) {
      return other instanceof CellSelection2 && other.$anchorCell.pos == this.$anchorCell.pos && other.$headCell.pos == this.$headCell.pos;
    }
    static rowSelection($anchorCell, $headCell = $anchorCell) {
      const table = $anchorCell.node(-1);
      const map2 = TableMap.get(table);
      const tableStart = $anchorCell.start(-1);
      const anchorRect = map2.findCell($anchorCell.pos - tableStart);
      const headRect = map2.findCell($headCell.pos - tableStart);
      const doc3 = $anchorCell.node(0);
      if (anchorRect.left <= headRect.left) {
        if (anchorRect.left > 0) $anchorCell = doc3.resolve(tableStart + map2.map[anchorRect.top * map2.width]);
        if (headRect.right < map2.width) $headCell = doc3.resolve(tableStart + map2.map[map2.width * (headRect.top + 1) - 1]);
      } else {
        if (headRect.left > 0) $headCell = doc3.resolve(tableStart + map2.map[headRect.top * map2.width]);
        if (anchorRect.right < map2.width) $anchorCell = doc3.resolve(tableStart + map2.map[map2.width * (anchorRect.top + 1) - 1]);
      }
      return new CellSelection2($anchorCell, $headCell);
    }
    toJSON() {
      return {
        type: "cell",
        anchor: this.$anchorCell.pos,
        head: this.$headCell.pos
      };
    }
    static fromJSON(doc3, json) {
      return new CellSelection2(doc3.resolve(json.anchor), doc3.resolve(json.head));
    }
    static create(doc3, anchorCell, headCell = anchorCell) {
      return new CellSelection2(doc3.resolve(anchorCell), doc3.resolve(headCell));
    }
    getBookmark() {
      return new CellBookmark(this.$anchorCell.pos, this.$headCell.pos);
    }
  };
  CellSelection.prototype.visible = false;
  Selection.jsonID("cell", CellSelection);
  var CellBookmark = class CellBookmark2 {
    constructor(anchor, head) {
      this.anchor = anchor;
      this.head = head;
    }
    map(mapping) {
      return new CellBookmark2(mapping.map(this.anchor), mapping.map(this.head));
    }
    resolve(doc3) {
      const $anchorCell = doc3.resolve(this.anchor), $headCell = doc3.resolve(this.head);
      if ($anchorCell.parent.type.spec.tableRole == "row" && $headCell.parent.type.spec.tableRole == "row" && $anchorCell.index() < $anchorCell.parent.childCount && $headCell.index() < $headCell.parent.childCount && inSameTable($anchorCell, $headCell)) return new CellSelection($anchorCell, $headCell);
      else return Selection.near($headCell, 1);
    }
  };
  function drawCellSelection(state) {
    if (!(state.selection instanceof CellSelection)) return null;
    const cells = [];
    state.selection.forEachCell((node, pos) => {
      cells.push(Decoration.node(pos, pos + node.nodeSize, { class: "selectedCell" }));
    });
    return DecorationSet.create(state.doc, cells);
  }
  function isCellBoundarySelection({ $from, $to }) {
    if ($from.pos == $to.pos || $from.pos < $to.pos - 6) return false;
    let afterFrom = $from.pos;
    let beforeTo = $to.pos;
    let depth = $from.depth;
    for (; depth >= 0; depth--, afterFrom++) if ($from.after(depth + 1) < $from.end(depth)) break;
    for (let d = $to.depth; d >= 0; d--, beforeTo--) if ($to.before(d + 1) > $to.start(d)) break;
    return afterFrom == beforeTo && /row|table/.test($from.node(depth).type.spec.tableRole);
  }
  function isTextSelectionAcrossCells({ $from, $to }) {
    let fromCellBoundaryNode;
    let toCellBoundaryNode;
    for (let i2 = $from.depth; i2 > 0; i2--) {
      const node = $from.node(i2);
      if (node.type.spec.tableRole === "cell" || node.type.spec.tableRole === "header_cell") {
        fromCellBoundaryNode = node;
        break;
      }
    }
    for (let i2 = $to.depth; i2 > 0; i2--) {
      const node = $to.node(i2);
      if (node.type.spec.tableRole === "cell" || node.type.spec.tableRole === "header_cell") {
        toCellBoundaryNode = node;
        break;
      }
    }
    return fromCellBoundaryNode !== toCellBoundaryNode && $to.parentOffset === 0;
  }
  function normalizeSelection(state, tr, allowTableNodeSelection) {
    const sel = (tr || state).selection;
    const doc3 = (tr || state).doc;
    let normalize2;
    let role;
    if (sel instanceof NodeSelection && (role = sel.node.type.spec.tableRole)) {
      if (role == "cell" || role == "header_cell") normalize2 = CellSelection.create(doc3, sel.from);
      else if (role == "row") {
        const $cell = doc3.resolve(sel.from + 1);
        normalize2 = CellSelection.rowSelection($cell, $cell);
      } else if (!allowTableNodeSelection) {
        const map2 = TableMap.get(sel.node);
        const start = sel.from + 1;
        const lastCell = start + map2.map[map2.width * map2.height - 1];
        normalize2 = CellSelection.create(doc3, start + 1, lastCell);
      }
    } else if (sel instanceof TextSelection && isCellBoundarySelection(sel)) normalize2 = TextSelection.create(doc3, sel.from);
    else if (sel instanceof TextSelection && isTextSelectionAcrossCells(sel)) normalize2 = TextSelection.create(doc3, sel.$from.start(), sel.$from.end());
    if (normalize2) (tr || (tr = state.tr)).setSelection(normalize2);
    return tr;
  }
  var fixTablesKey = new PluginKey("fix-tables");
  function changedDescendants(old, cur, offset, f) {
    const oldSize = old.childCount, curSize = cur.childCount;
    outer: for (let i2 = 0, j = 0; i2 < curSize; i2++) {
      const child = cur.child(i2);
      for (let scan = j, e = Math.min(oldSize, i2 + 3); scan < e; scan++) if (old.child(scan) == child) {
        j = scan + 1;
        offset += child.nodeSize;
        continue outer;
      }
      f(child, offset);
      if (j < oldSize && old.child(j).sameMarkup(child)) changedDescendants(old.child(j), child, offset + 1, f);
      else child.nodesBetween(0, child.content.size, f, offset + 1);
      offset += child.nodeSize;
    }
  }
  function fixTables(state, oldState) {
    let tr;
    const check = (node, pos) => {
      if (node.type.spec.tableRole == "table") tr = fixTable(state, node, pos, tr);
    };
    if (!oldState) state.doc.descendants(check);
    else if (oldState.doc != state.doc) changedDescendants(oldState.doc, state.doc, 0, check);
    return tr;
  }
  function fixTable(state, table, tablePos, tr) {
    const map2 = TableMap.get(table);
    if (!map2.problems) return tr;
    if (!tr) tr = state.tr;
    const mustAdd = [];
    for (let i2 = 0; i2 < map2.height; i2++) mustAdd.push(0);
    for (let i2 = 0; i2 < map2.problems.length; i2++) {
      const prob = map2.problems[i2];
      if (prob.type == "collision") {
        const cell = table.nodeAt(prob.pos);
        if (!cell) continue;
        const attrs = cell.attrs;
        for (let j = 0; j < attrs.rowspan; j++) mustAdd[prob.row + j] += prob.n;
        tr.setNodeMarkup(tr.mapping.map(tablePos + 1 + prob.pos), null, removeColSpan(attrs, attrs.colspan - prob.n, prob.n));
      } else if (prob.type == "missing") mustAdd[prob.row] += prob.n;
      else if (prob.type == "overlong_rowspan") {
        const cell = table.nodeAt(prob.pos);
        if (!cell) continue;
        tr.setNodeMarkup(tr.mapping.map(tablePos + 1 + prob.pos), null, __spreadProps(__spreadValues({}, cell.attrs), {
          rowspan: cell.attrs.rowspan - prob.n
        }));
      } else if (prob.type == "colwidth mismatch") {
        const cell = table.nodeAt(prob.pos);
        if (!cell) continue;
        tr.setNodeMarkup(tr.mapping.map(tablePos + 1 + prob.pos), null, __spreadProps(__spreadValues({}, cell.attrs), {
          colwidth: prob.colwidth
        }));
      } else if (prob.type == "zero_sized") {
        const pos = tr.mapping.map(tablePos);
        tr.delete(pos, pos + table.nodeSize);
      }
    }
    let first, last;
    for (let i2 = 0; i2 < mustAdd.length; i2++) if (mustAdd[i2]) {
      if (first == null) first = i2;
      last = i2;
    }
    for (let i2 = 0, pos = tablePos + 1; i2 < map2.height; i2++) {
      const row = table.child(i2);
      const end = pos + row.nodeSize;
      const add = mustAdd[i2];
      if (add > 0) {
        let role = "cell";
        if (row.firstChild) role = row.firstChild.type.spec.tableRole;
        const nodes2 = [];
        for (let j = 0; j < add; j++) {
          const node = tableNodeTypes(state.schema)[role].createAndFill();
          if (node) nodes2.push(node);
        }
        const side = (i2 == 0 || first == i2 - 1) && last == i2 ? pos + 1 : end - 1;
        tr.insert(tr.mapping.map(side), nodes2);
      }
      pos = end;
    }
    return tr.setMeta(fixTablesKey, { fixTables: true });
  }
  function selectedRect(state) {
    const sel = state.selection;
    const $pos = selectionCell(state);
    const table = $pos.node(-1);
    const tableStart = $pos.start(-1);
    const map2 = TableMap.get(table);
    return __spreadProps(__spreadValues({}, sel instanceof CellSelection ? map2.rectBetween(sel.$anchorCell.pos - tableStart, sel.$headCell.pos - tableStart) : map2.findCell($pos.pos - tableStart)), {
      tableStart,
      map: map2,
      table
    });
  }
  function addColumn(tr, { map: map2, tableStart, table }, col) {
    let refColumn = col > 0 ? -1 : 0;
    if (columnIsHeader(map2, table, col + refColumn)) refColumn = col == 0 || col == map2.width ? null : 0;
    for (let row = 0; row < map2.height; row++) {
      const index = row * map2.width + col;
      if (col > 0 && col < map2.width && map2.map[index - 1] == map2.map[index]) {
        const pos = map2.map[index];
        const cell = table.nodeAt(pos);
        tr.setNodeMarkup(tr.mapping.map(tableStart + pos), null, addColSpan(cell.attrs, col - map2.colCount(pos)));
        row += cell.attrs.rowspan - 1;
      } else {
        const type = refColumn == null ? tableNodeTypes(table.type.schema).cell : table.nodeAt(map2.map[index + refColumn]).type;
        const pos = map2.positionAt(row, col, table);
        tr.insert(tr.mapping.map(tableStart + pos), type.createAndFill());
      }
    }
    return tr;
  }
  function addColumnBefore(state, dispatch) {
    if (!isInTable(state)) return false;
    if (dispatch) {
      const rect = selectedRect(state);
      dispatch(addColumn(state.tr, rect, rect.left));
    }
    return true;
  }
  function addColumnAfter(state, dispatch) {
    if (!isInTable(state)) return false;
    if (dispatch) {
      const rect = selectedRect(state);
      dispatch(addColumn(state.tr, rect, rect.right));
    }
    return true;
  }
  function removeColumn(tr, { map: map2, table, tableStart }, col) {
    const mapStart = tr.mapping.maps.length;
    for (let row = 0; row < map2.height; ) {
      const index = row * map2.width + col;
      const pos = map2.map[index];
      const cell = table.nodeAt(pos);
      const attrs = cell.attrs;
      if (col > 0 && map2.map[index - 1] == pos || col < map2.width - 1 && map2.map[index + 1] == pos) tr.setNodeMarkup(tr.mapping.slice(mapStart).map(tableStart + pos), null, removeColSpan(attrs, col - map2.colCount(pos)));
      else {
        const start = tr.mapping.slice(mapStart).map(tableStart + pos);
        tr.delete(start, start + cell.nodeSize);
      }
      row += attrs.rowspan;
    }
  }
  function deleteColumn(state, dispatch) {
    if (!isInTable(state)) return false;
    if (dispatch) {
      const rect = selectedRect(state);
      const tr = state.tr;
      if (rect.left == 0 && rect.right == rect.map.width) return false;
      for (let i2 = rect.right - 1; ; i2--) {
        removeColumn(tr, rect, i2);
        if (i2 == rect.left) break;
        const table = rect.tableStart ? tr.doc.nodeAt(rect.tableStart - 1) : tr.doc;
        if (!table) throw new RangeError("No table found");
        rect.table = table;
        rect.map = TableMap.get(table);
      }
      dispatch(tr);
    }
    return true;
  }
  function rowIsHeader(map2, table, row) {
    var _table$nodeAt;
    const headerCell = tableNodeTypes(table.type.schema).header_cell;
    for (let col = 0; col < map2.width; col++) if (((_table$nodeAt = table.nodeAt(map2.map[col + row * map2.width])) === null || _table$nodeAt === void 0 ? void 0 : _table$nodeAt.type) != headerCell) return false;
    return true;
  }
  function addRow(tr, { map: map2, tableStart, table }, row) {
    let rowPos = tableStart;
    for (let i2 = 0; i2 < row; i2++) rowPos += table.child(i2).nodeSize;
    const cells = [];
    let refRow = row > 0 ? -1 : 0;
    if (rowIsHeader(map2, table, row + refRow)) refRow = row == 0 || row == map2.height ? null : 0;
    for (let col = 0, index = map2.width * row; col < map2.width; col++, index++) if (row > 0 && row < map2.height && map2.map[index] == map2.map[index - map2.width]) {
      const pos = map2.map[index];
      const attrs = table.nodeAt(pos).attrs;
      tr.setNodeMarkup(tableStart + pos, null, __spreadProps(__spreadValues({}, attrs), {
        rowspan: attrs.rowspan + 1
      }));
      col += attrs.colspan - 1;
    } else {
      var _table$nodeAt2;
      const type = refRow == null ? tableNodeTypes(table.type.schema).cell : (_table$nodeAt2 = table.nodeAt(map2.map[index + refRow * map2.width])) === null || _table$nodeAt2 === void 0 ? void 0 : _table$nodeAt2.type;
      const node = type === null || type === void 0 ? void 0 : type.createAndFill();
      if (node) cells.push(node);
    }
    tr.insert(rowPos, tableNodeTypes(table.type.schema).row.create(null, cells));
    return tr;
  }
  function addRowBefore(state, dispatch) {
    if (!isInTable(state)) return false;
    if (dispatch) {
      const rect = selectedRect(state);
      dispatch(addRow(state.tr, rect, rect.top));
    }
    return true;
  }
  function addRowAfter(state, dispatch) {
    if (!isInTable(state)) return false;
    if (dispatch) {
      const rect = selectedRect(state);
      dispatch(addRow(state.tr, rect, rect.bottom));
    }
    return true;
  }
  function removeRow(tr, { map: map2, table, tableStart }, row) {
    let rowPos = 0;
    for (let i2 = 0; i2 < row; i2++) rowPos += table.child(i2).nodeSize;
    const nextRow = rowPos + table.child(row).nodeSize;
    const mapFrom = tr.mapping.maps.length;
    tr.delete(rowPos + tableStart, nextRow + tableStart);
    const seen = /* @__PURE__ */ new Set();
    for (let col = 0, index = row * map2.width; col < map2.width; col++, index++) {
      const pos = map2.map[index];
      if (seen.has(pos)) continue;
      seen.add(pos);
      if (row > 0 && pos == map2.map[index - map2.width]) {
        const attrs = table.nodeAt(pos).attrs;
        tr.setNodeMarkup(tr.mapping.slice(mapFrom).map(pos + tableStart), null, __spreadProps(__spreadValues({}, attrs), {
          rowspan: attrs.rowspan - 1
        }));
        col += attrs.colspan - 1;
      } else if (row < map2.height && pos == map2.map[index + map2.width]) {
        const cell = table.nodeAt(pos);
        const attrs = cell.attrs;
        const copy2 = cell.type.create(__spreadProps(__spreadValues({}, attrs), {
          rowspan: cell.attrs.rowspan - 1
        }), cell.content);
        const newPos = map2.positionAt(row + 1, col, table);
        tr.insert(tr.mapping.slice(mapFrom).map(tableStart + newPos), copy2);
        col += attrs.colspan - 1;
      }
    }
  }
  function deleteRow(state, dispatch) {
    if (!isInTable(state)) return false;
    if (dispatch) {
      const rect = selectedRect(state), tr = state.tr;
      if (rect.top == 0 && rect.bottom == rect.map.height) return false;
      for (let i2 = rect.bottom - 1; ; i2--) {
        removeRow(tr, rect, i2);
        if (i2 == rect.top) break;
        const table = rect.tableStart ? tr.doc.nodeAt(rect.tableStart - 1) : tr.doc;
        if (!table) throw new RangeError("No table found");
        rect.table = table;
        rect.map = TableMap.get(rect.table);
      }
      dispatch(tr);
    }
    return true;
  }
  function isEmpty(cell) {
    const c = cell.content;
    return c.childCount == 1 && c.child(0).isTextblock && c.child(0).childCount == 0;
  }
  function cellsOverlapRectangle({ width, height, map: map2 }, rect) {
    let indexTop = rect.top * width + rect.left, indexLeft = indexTop;
    let indexBottom = (rect.bottom - 1) * width + rect.left, indexRight = indexTop + (rect.right - rect.left - 1);
    for (let i2 = rect.top; i2 < rect.bottom; i2++) {
      if (rect.left > 0 && map2[indexLeft] == map2[indexLeft - 1] || rect.right < width && map2[indexRight] == map2[indexRight + 1]) return true;
      indexLeft += width;
      indexRight += width;
    }
    for (let i2 = rect.left; i2 < rect.right; i2++) {
      if (rect.top > 0 && map2[indexTop] == map2[indexTop - width] || rect.bottom < height && map2[indexBottom] == map2[indexBottom + width]) return true;
      indexTop++;
      indexBottom++;
    }
    return false;
  }
  function mergeCells(state, dispatch) {
    const sel = state.selection;
    if (!(sel instanceof CellSelection) || sel.$anchorCell.pos == sel.$headCell.pos) return false;
    const rect = selectedRect(state), { map: map2 } = rect;
    if (cellsOverlapRectangle(map2, rect)) return false;
    if (dispatch) {
      const tr = state.tr;
      const seen = {};
      let content = Fragment.empty;
      let mergedPos;
      let mergedCell;
      for (let row = rect.top; row < rect.bottom; row++) for (let col = rect.left; col < rect.right; col++) {
        const cellPos = map2.map[row * map2.width + col];
        const cell = rect.table.nodeAt(cellPos);
        if (seen[cellPos] || !cell) continue;
        seen[cellPos] = true;
        if (mergedPos == null) {
          mergedPos = cellPos;
          mergedCell = cell;
        } else {
          if (!isEmpty(cell)) content = content.append(cell.content);
          const mapped = tr.mapping.map(cellPos + rect.tableStart);
          tr.delete(mapped, mapped + cell.nodeSize);
        }
      }
      if (mergedPos == null || mergedCell == null) return true;
      tr.setNodeMarkup(mergedPos + rect.tableStart, null, __spreadProps(__spreadValues({}, addColSpan(mergedCell.attrs, mergedCell.attrs.colspan, rect.right - rect.left - mergedCell.attrs.colspan)), {
        rowspan: rect.bottom - rect.top
      }));
      if (content.size > 0) {
        const end = mergedPos + 1 + mergedCell.content.size;
        const start = isEmpty(mergedCell) ? mergedPos + 1 : end;
        tr.replaceWith(start + rect.tableStart, end + rect.tableStart, content);
      }
      tr.setSelection(new CellSelection(tr.doc.resolve(mergedPos + rect.tableStart)));
      dispatch(tr);
    }
    return true;
  }
  function splitCell(state, dispatch) {
    const nodeTypes = tableNodeTypes(state.schema);
    return splitCellWithType(({ node }) => {
      return nodeTypes[node.type.spec.tableRole];
    })(state, dispatch);
  }
  function splitCellWithType(getCellType) {
    return (state, dispatch) => {
      const sel = state.selection;
      let cellNode;
      let cellPos;
      if (!(sel instanceof CellSelection)) {
        var _cellAround;
        cellNode = cellWrapping(sel.$from);
        if (!cellNode) return false;
        cellPos = (_cellAround = cellAround(sel.$from)) === null || _cellAround === void 0 ? void 0 : _cellAround.pos;
      } else {
        if (sel.$anchorCell.pos != sel.$headCell.pos) return false;
        cellNode = sel.$anchorCell.nodeAfter;
        cellPos = sel.$anchorCell.pos;
      }
      if (cellNode == null || cellPos == null) return false;
      if (cellNode.attrs.colspan == 1 && cellNode.attrs.rowspan == 1) return false;
      if (dispatch) {
        let baseAttrs = cellNode.attrs;
        const attrs = [];
        const colwidth = baseAttrs.colwidth;
        if (baseAttrs.rowspan > 1) baseAttrs = __spreadProps(__spreadValues({}, baseAttrs), {
          rowspan: 1
        });
        if (baseAttrs.colspan > 1) baseAttrs = __spreadProps(__spreadValues({}, baseAttrs), {
          colspan: 1
        });
        const rect = selectedRect(state), tr = state.tr;
        for (let i2 = 0; i2 < rect.right - rect.left; i2++) attrs.push(colwidth ? __spreadProps(__spreadValues({}, baseAttrs), {
          colwidth: colwidth && colwidth[i2] ? [colwidth[i2]] : null
        }) : baseAttrs);
        let lastCell;
        for (let row = rect.top; row < rect.bottom; row++) {
          let pos = rect.map.positionAt(row, rect.left, rect.table);
          if (row == rect.top) pos += cellNode.nodeSize;
          for (let col = rect.left, i2 = 0; col < rect.right; col++, i2++) {
            if (col == rect.left && row == rect.top) continue;
            tr.insert(lastCell = tr.mapping.map(pos + rect.tableStart, 1), getCellType({
              node: cellNode,
              row,
              col
            }).createAndFill(attrs[i2]));
          }
        }
        tr.setNodeMarkup(cellPos, getCellType({
          node: cellNode,
          row: rect.top,
          col: rect.left
        }), attrs[0]);
        if (sel instanceof CellSelection) tr.setSelection(new CellSelection(tr.doc.resolve(sel.$anchorCell.pos), lastCell ? tr.doc.resolve(lastCell) : void 0));
        dispatch(tr);
      }
      return true;
    };
  }
  function deprecated_toggleHeader(type) {
    return function(state, dispatch) {
      if (!isInTable(state)) return false;
      if (dispatch) {
        const types = tableNodeTypes(state.schema);
        const rect = selectedRect(state), tr = state.tr;
        const cells = rect.map.cellsInRect(type == "column" ? {
          left: rect.left,
          top: 0,
          right: rect.right,
          bottom: rect.map.height
        } : type == "row" ? {
          left: 0,
          top: rect.top,
          right: rect.map.width,
          bottom: rect.bottom
        } : rect);
        const nodes2 = cells.map((pos) => rect.table.nodeAt(pos));
        for (let i2 = 0; i2 < cells.length; i2++) if (nodes2[i2].type == types.header_cell) tr.setNodeMarkup(rect.tableStart + cells[i2], types.cell, nodes2[i2].attrs);
        if (tr.steps.length === 0) for (let i2 = 0; i2 < cells.length; i2++) tr.setNodeMarkup(rect.tableStart + cells[i2], types.header_cell, nodes2[i2].attrs);
        dispatch(tr);
      }
      return true;
    };
  }
  function isHeaderEnabledByType(type, rect, types) {
    const cellPositions = rect.map.cellsInRect({
      left: 0,
      top: 0,
      right: type == "row" ? rect.map.width : 1,
      bottom: type == "column" ? rect.map.height : 1
    });
    for (let i2 = 0; i2 < cellPositions.length; i2++) {
      const cell = rect.table.nodeAt(cellPositions[i2]);
      if (cell && cell.type !== types.header_cell) return false;
    }
    return true;
  }
  function toggleHeader(type, options) {
    options = options || { useDeprecatedLogic: false };
    if (options.useDeprecatedLogic) return deprecated_toggleHeader(type);
    return function(state, dispatch) {
      if (!isInTable(state)) return false;
      if (dispatch) {
        const types = tableNodeTypes(state.schema);
        const rect = selectedRect(state), tr = state.tr;
        const isHeaderRowEnabled = isHeaderEnabledByType("row", rect, types);
        const isHeaderColumnEnabled = isHeaderEnabledByType("column", rect, types);
        const selectionStartsAt = (type === "column" ? isHeaderRowEnabled : type === "row" ? isHeaderColumnEnabled : false) ? 1 : 0;
        const cellsRect = type == "column" ? {
          left: 0,
          top: selectionStartsAt,
          right: 1,
          bottom: rect.map.height
        } : type == "row" ? {
          left: selectionStartsAt,
          top: 0,
          right: rect.map.width,
          bottom: 1
        } : rect;
        const newType = type == "column" ? isHeaderColumnEnabled ? types.cell : types.header_cell : type == "row" ? isHeaderRowEnabled ? types.cell : types.header_cell : types.cell;
        rect.map.cellsInRect(cellsRect).forEach((relativeCellPos) => {
          const cellPos = relativeCellPos + rect.tableStart;
          const cell = tr.doc.nodeAt(cellPos);
          if (cell) tr.setNodeMarkup(cellPos, newType, cell.attrs);
        });
        dispatch(tr);
      }
      return true;
    };
  }
  var toggleHeaderRow = toggleHeader("row", { useDeprecatedLogic: true });
  var toggleHeaderColumn = toggleHeader("column", { useDeprecatedLogic: true });
  var toggleHeaderCell = toggleHeader("cell", { useDeprecatedLogic: true });
  function findNextCell($cell, dir) {
    if (dir < 0) {
      const before = $cell.nodeBefore;
      if (before) return $cell.pos - before.nodeSize;
      for (let row = $cell.index(-1) - 1, rowEnd = $cell.before(); row >= 0; row--) {
        const rowNode = $cell.node(-1).child(row);
        const lastChild = rowNode.lastChild;
        if (lastChild) return rowEnd - 1 - lastChild.nodeSize;
        rowEnd -= rowNode.nodeSize;
      }
    } else {
      if ($cell.index() < $cell.parent.childCount - 1) return $cell.pos + $cell.nodeAfter.nodeSize;
      const table = $cell.node(-1);
      for (let row = $cell.indexAfter(-1), rowStart = $cell.after(); row < table.childCount; row++) {
        const rowNode = table.child(row);
        if (rowNode.childCount) return rowStart + 1;
        rowStart += rowNode.nodeSize;
      }
    }
    return null;
  }
  function goToNextCell(direction) {
    return function(state, dispatch) {
      if (!isInTable(state)) return false;
      const cell = findNextCell(selectionCell(state), direction);
      if (cell == null) return false;
      if (dispatch) {
        const $cell = state.doc.resolve(cell);
        dispatch(state.tr.setSelection(TextSelection.between($cell, moveCellForward($cell))).scrollIntoView());
      }
      return true;
    };
  }
  function deleteTable(state, dispatch) {
    const $pos = state.selection.$anchor;
    for (let d = $pos.depth; d > 0; d--) if ($pos.node(d).type.spec.tableRole == "table") {
      if (dispatch) dispatch(state.tr.delete($pos.before(d), $pos.after(d)).scrollIntoView());
      return true;
    }
    return false;
  }
  function deleteCellSelection(state, dispatch) {
    const sel = state.selection;
    if (!(sel instanceof CellSelection)) return false;
    if (dispatch) {
      const tr = state.tr;
      const baseContent = tableNodeTypes(state.schema).cell.createAndFill().content;
      sel.forEachCell((cell, pos) => {
        if (!cell.content.eq(baseContent)) tr.replace(tr.mapping.map(pos + 1), tr.mapping.map(pos + cell.nodeSize - 1), new Slice(baseContent, 0, 0));
      });
      if (tr.docChanged) dispatch(tr);
    }
    return true;
  }
  function pastedCells(slice2) {
    if (slice2.size === 0) return null;
    let { content, openStart, openEnd } = slice2;
    while (content.childCount == 1 && (openStart > 0 && openEnd > 0 || content.child(0).type.spec.tableRole == "table")) {
      openStart--;
      openEnd--;
      content = content.child(0).content;
    }
    const first = content.child(0);
    const role = first.type.spec.tableRole;
    const schema2 = first.type.schema, rows = [];
    if (role == "row") for (let i2 = 0; i2 < content.childCount; i2++) {
      let cells = content.child(i2).content;
      const left = i2 ? 0 : Math.max(0, openStart - 1);
      const right = i2 < content.childCount - 1 ? 0 : Math.max(0, openEnd - 1);
      if (left || right) cells = fitSlice(tableNodeTypes(schema2).row, new Slice(cells, left, right)).content;
      rows.push(cells);
    }
    else if (role == "cell" || role == "header_cell") rows.push(openStart || openEnd ? fitSlice(tableNodeTypes(schema2).row, new Slice(content, openStart, openEnd)).content : content);
    else return null;
    return ensureRectangular(schema2, rows);
  }
  function ensureRectangular(schema2, rows) {
    const widths = [];
    for (let i2 = 0; i2 < rows.length; i2++) {
      const row = rows[i2];
      for (let j = row.childCount - 1; j >= 0; j--) {
        const { rowspan, colspan } = row.child(j).attrs;
        for (let r = i2; r < i2 + rowspan; r++) widths[r] = (widths[r] || 0) + colspan;
      }
    }
    let width = 0;
    for (let r = 0; r < widths.length; r++) width = Math.max(width, widths[r]);
    for (let r = 0; r < widths.length; r++) {
      if (r >= rows.length) rows.push(Fragment.empty);
      if (widths[r] < width) {
        const empty2 = tableNodeTypes(schema2).cell.createAndFill();
        const cells = [];
        for (let i2 = widths[r]; i2 < width; i2++) cells.push(empty2);
        rows[r] = rows[r].append(Fragment.from(cells));
      }
    }
    return {
      height: rows.length,
      width,
      rows
    };
  }
  function fitSlice(nodeType, slice2) {
    const node = nodeType.createAndFill();
    return new Transform(node).replace(0, node.content.size, slice2).doc;
  }
  function clipCells({ width, height, rows }, newWidth, newHeight) {
    if (width != newWidth) {
      const added = [];
      const newRows = [];
      for (let row = 0; row < rows.length; row++) {
        const frag = rows[row], cells = [];
        for (let col = added[row] || 0, i2 = 0; col < newWidth; i2++) {
          let cell = frag.child(i2 % frag.childCount);
          if (col + cell.attrs.colspan > newWidth) cell = cell.type.createChecked(removeColSpan(cell.attrs, cell.attrs.colspan, col + cell.attrs.colspan - newWidth), cell.content);
          cells.push(cell);
          col += cell.attrs.colspan;
          for (let j = 1; j < cell.attrs.rowspan; j++) added[row + j] = (added[row + j] || 0) + cell.attrs.colspan;
        }
        newRows.push(Fragment.from(cells));
      }
      rows = newRows;
      width = newWidth;
    }
    if (height != newHeight) {
      const newRows = [];
      for (let row = 0, i2 = 0; row < newHeight; row++, i2++) {
        const cells = [], source = rows[i2 % height];
        for (let j = 0; j < source.childCount; j++) {
          let cell = source.child(j);
          if (row + cell.attrs.rowspan > newHeight) cell = cell.type.create(__spreadProps(__spreadValues({}, cell.attrs), {
            rowspan: Math.max(1, newHeight - cell.attrs.rowspan)
          }), cell.content);
          cells.push(cell);
        }
        newRows.push(Fragment.from(cells));
      }
      rows = newRows;
      height = newHeight;
    }
    return {
      width,
      height,
      rows
    };
  }
  function growTable(tr, map2, table, start, width, height, mapFrom) {
    const schema2 = tr.doc.type.schema;
    const types = tableNodeTypes(schema2);
    let empty2;
    let emptyHead;
    if (width > map2.width) for (let row = 0, rowEnd = 0; row < map2.height; row++) {
      const rowNode = table.child(row);
      rowEnd += rowNode.nodeSize;
      const cells = [];
      let add;
      if (rowNode.lastChild == null || rowNode.lastChild.type == types.cell) add = empty2 || (empty2 = types.cell.createAndFill());
      else add = emptyHead || (emptyHead = types.header_cell.createAndFill());
      for (let i2 = map2.width; i2 < width; i2++) cells.push(add);
      tr.insert(tr.mapping.slice(mapFrom).map(rowEnd - 1 + start), cells);
    }
    if (height > map2.height) {
      const cells = [];
      for (let i2 = 0, start$1 = (map2.height - 1) * map2.width; i2 < Math.max(map2.width, width); i2++) {
        const header = i2 >= map2.width ? false : table.nodeAt(map2.map[start$1 + i2]).type == types.header_cell;
        cells.push(header ? emptyHead || (emptyHead = types.header_cell.createAndFill()) : empty2 || (empty2 = types.cell.createAndFill()));
      }
      const emptyRow = types.row.create(null, Fragment.from(cells)), rows = [];
      for (let i2 = map2.height; i2 < height; i2++) rows.push(emptyRow);
      tr.insert(tr.mapping.slice(mapFrom).map(start + table.nodeSize - 2), rows);
    }
    return !!(empty2 || emptyHead);
  }
  function isolateHorizontal(tr, map2, table, start, left, right, top, mapFrom) {
    if (top == 0 || top == map2.height) return false;
    let found2 = false;
    for (let col = left; col < right; col++) {
      const index = top * map2.width + col, pos = map2.map[index];
      if (map2.map[index - map2.width] == pos) {
        found2 = true;
        const cell = table.nodeAt(pos);
        const { top: cellTop, left: cellLeft } = map2.findCell(pos);
        tr.setNodeMarkup(tr.mapping.slice(mapFrom).map(pos + start), null, __spreadProps(__spreadValues({}, cell.attrs), {
          rowspan: top - cellTop
        }));
        tr.insert(tr.mapping.slice(mapFrom).map(map2.positionAt(top, cellLeft, table)), cell.type.createAndFill(__spreadProps(__spreadValues({}, cell.attrs), {
          rowspan: cellTop + cell.attrs.rowspan - top
        })));
        col += cell.attrs.colspan - 1;
      }
    }
    return found2;
  }
  function isolateVertical(tr, map2, table, start, top, bottom, left, mapFrom) {
    if (left == 0 || left == map2.width) return false;
    let found2 = false;
    for (let row = top; row < bottom; row++) {
      const index = row * map2.width + left, pos = map2.map[index];
      if (map2.map[index - 1] == pos) {
        found2 = true;
        const cell = table.nodeAt(pos);
        const cellLeft = map2.colCount(pos);
        const updatePos = tr.mapping.slice(mapFrom).map(pos + start);
        tr.setNodeMarkup(updatePos, null, removeColSpan(cell.attrs, left - cellLeft, cell.attrs.colspan - (left - cellLeft)));
        tr.insert(updatePos + cell.nodeSize, cell.type.createAndFill(removeColSpan(cell.attrs, 0, left - cellLeft)));
        row += cell.attrs.rowspan - 1;
      }
    }
    return found2;
  }
  function insertCells(state, dispatch, tableStart, rect, cells) {
    let table = tableStart ? state.doc.nodeAt(tableStart - 1) : state.doc;
    if (!table) throw new Error("No table found");
    let map2 = TableMap.get(table);
    const { top, left } = rect;
    const right = left + cells.width, bottom = top + cells.height;
    const tr = state.tr;
    let mapFrom = 0;
    function recomp() {
      table = tableStart ? tr.doc.nodeAt(tableStart - 1) : tr.doc;
      if (!table) throw new Error("No table found");
      map2 = TableMap.get(table);
      mapFrom = tr.mapping.maps.length;
    }
    if (growTable(tr, map2, table, tableStart, right, bottom, mapFrom)) recomp();
    if (isolateHorizontal(tr, map2, table, tableStart, left, right, top, mapFrom)) recomp();
    if (isolateHorizontal(tr, map2, table, tableStart, left, right, bottom, mapFrom)) recomp();
    if (isolateVertical(tr, map2, table, tableStart, top, bottom, left, mapFrom)) recomp();
    if (isolateVertical(tr, map2, table, tableStart, top, bottom, right, mapFrom)) recomp();
    for (let row = top; row < bottom; row++) {
      const from2 = map2.positionAt(row, left, table), to = map2.positionAt(row, right, table);
      tr.replace(tr.mapping.slice(mapFrom).map(from2 + tableStart), tr.mapping.slice(mapFrom).map(to + tableStart), new Slice(cells.rows[row - top], 0, 0));
    }
    recomp();
    tr.setSelection(new CellSelection(tr.doc.resolve(tableStart + map2.positionAt(top, left, table)), tr.doc.resolve(tableStart + map2.positionAt(bottom - 1, right - 1, table))));
    dispatch(tr);
  }
  var handleKeyDown2 = keydownHandler({
    ArrowLeft: arrow2("horiz", -1),
    ArrowRight: arrow2("horiz", 1),
    ArrowUp: arrow2("vert", -1),
    ArrowDown: arrow2("vert", 1),
    "Shift-ArrowLeft": shiftArrow("horiz", -1),
    "Shift-ArrowRight": shiftArrow("horiz", 1),
    "Shift-ArrowUp": shiftArrow("vert", -1),
    "Shift-ArrowDown": shiftArrow("vert", 1),
    Backspace: deleteCellSelection,
    "Mod-Backspace": deleteCellSelection,
    Delete: deleteCellSelection,
    "Mod-Delete": deleteCellSelection
  });
  function maybeSetSelection(state, dispatch, selection) {
    if (selection.eq(state.selection)) return false;
    if (dispatch) dispatch(state.tr.setSelection(selection).scrollIntoView());
    return true;
  }
  function arrow2(axis, dir) {
    return (state, dispatch, view) => {
      if (!view) return false;
      const sel = state.selection;
      if (sel instanceof CellSelection) return maybeSetSelection(state, dispatch, Selection.near(sel.$headCell, dir));
      if (axis != "horiz" && !sel.empty) return false;
      const end = atEndOfCell(view, axis, dir);
      if (end == null) return false;
      if (axis == "horiz") return maybeSetSelection(state, dispatch, Selection.near(state.doc.resolve(sel.head + dir), dir));
      else {
        const $cell = state.doc.resolve(end);
        const $next = nextCell($cell, axis, dir);
        let newSel;
        if ($next) newSel = Selection.near($next, 1);
        else if (dir < 0) newSel = Selection.near(state.doc.resolve($cell.before(-1)), -1);
        else newSel = Selection.near(state.doc.resolve($cell.after(-1)), 1);
        return maybeSetSelection(state, dispatch, newSel);
      }
    };
  }
  function shiftArrow(axis, dir) {
    return (state, dispatch, view) => {
      if (!view) return false;
      const sel = state.selection;
      let cellSel;
      if (sel instanceof CellSelection) cellSel = sel;
      else {
        const end = atEndOfCell(view, axis, dir);
        if (end == null) return false;
        cellSel = new CellSelection(state.doc.resolve(end));
      }
      const $head = nextCell(cellSel.$headCell, axis, dir);
      if (!$head) return false;
      return maybeSetSelection(state, dispatch, new CellSelection(cellSel.$anchorCell, $head));
    };
  }
  function handleTripleClick2(view, pos) {
    const doc3 = view.state.doc, $cell = cellAround(doc3.resolve(pos));
    if (!$cell) return false;
    view.dispatch(view.state.tr.setSelection(new CellSelection($cell)));
    return true;
  }
  function handlePaste(view, _, slice2) {
    if (!isInTable(view.state)) return false;
    let cells = pastedCells(slice2);
    const sel = view.state.selection;
    if (sel instanceof CellSelection) {
      if (!cells) cells = {
        width: 1,
        height: 1,
        rows: [Fragment.from(fitSlice(tableNodeTypes(view.state.schema).cell, slice2))]
      };
      const table = sel.$anchorCell.node(-1);
      const start = sel.$anchorCell.start(-1);
      const rect = TableMap.get(table).rectBetween(sel.$anchorCell.pos - start, sel.$headCell.pos - start);
      cells = clipCells(cells, rect.right - rect.left, rect.bottom - rect.top);
      insertCells(view.state, view.dispatch, start, rect, cells);
      return true;
    } else if (cells) {
      const $cell = selectionCell(view.state);
      const start = $cell.start(-1);
      insertCells(view.state, view.dispatch, start, TableMap.get($cell.node(-1)).findCell($cell.pos - start), cells);
      return true;
    } else return false;
  }
  function handleMouseDown$1(view, startEvent) {
    var _cellUnderMouse;
    if (startEvent.button != 0) return;
    if (startEvent.ctrlKey || startEvent.metaKey) return;
    const startDOMCell = domInCell(view, startEvent.target);
    let $anchor;
    if (startEvent.shiftKey && view.state.selection instanceof CellSelection) {
      setCellSelection(view.state.selection.$anchorCell, startEvent);
      startEvent.preventDefault();
    } else if (startEvent.shiftKey && startDOMCell && ($anchor = cellAround(view.state.selection.$anchor)) != null && ((_cellUnderMouse = cellUnderMouse(view, startEvent)) === null || _cellUnderMouse === void 0 ? void 0 : _cellUnderMouse.pos) != $anchor.pos) {
      setCellSelection($anchor, startEvent);
      startEvent.preventDefault();
    } else if (!startDOMCell) return;
    function setCellSelection($anchor$1, event) {
      let $head = cellUnderMouse(view, event);
      const starting = tableEditingKey.getState(view.state) == null;
      if (!$head || !inSameTable($anchor$1, $head)) if (starting) $head = $anchor$1;
      else return;
      const selection = new CellSelection($anchor$1, $head);
      if (starting || !view.state.selection.eq(selection)) {
        const tr = view.state.tr.setSelection(selection);
        if (starting) tr.setMeta(tableEditingKey, $anchor$1.pos);
        view.dispatch(tr);
      }
    }
    function stop() {
      view.root.removeEventListener("mouseup", stop);
      view.root.removeEventListener("dragstart", stop);
      view.root.removeEventListener("mousemove", move);
      if (tableEditingKey.getState(view.state) != null) view.dispatch(view.state.tr.setMeta(tableEditingKey, -1));
    }
    function move(_event) {
      const event = _event;
      const anchor = tableEditingKey.getState(view.state);
      let $anchor$1;
      if (anchor != null) $anchor$1 = view.state.doc.resolve(anchor);
      else if (domInCell(view, event.target) != startDOMCell) {
        $anchor$1 = cellUnderMouse(view, startEvent);
        if (!$anchor$1) return stop();
      }
      if ($anchor$1) setCellSelection($anchor$1, event);
    }
    view.root.addEventListener("mouseup", stop);
    view.root.addEventListener("dragstart", stop);
    view.root.addEventListener("mousemove", move);
  }
  function atEndOfCell(view, axis, dir) {
    if (!(view.state.selection instanceof TextSelection)) return null;
    const { $head } = view.state.selection;
    for (let d = $head.depth - 1; d >= 0; d--) {
      const parent = $head.node(d);
      if ((dir < 0 ? $head.index(d) : $head.indexAfter(d)) != (dir < 0 ? 0 : parent.childCount)) return null;
      if (parent.type.spec.tableRole == "cell" || parent.type.spec.tableRole == "header_cell") {
        const cellPos = $head.before(d);
        const dirStr = axis == "vert" ? dir > 0 ? "down" : "up" : dir > 0 ? "right" : "left";
        return view.endOfTextblock(dirStr) ? cellPos : null;
      }
    }
    return null;
  }
  function domInCell(view, dom) {
    for (; dom && dom != view.dom; dom = dom.parentNode) if (dom.nodeName == "TD" || dom.nodeName == "TH") return dom;
    return null;
  }
  function cellUnderMouse(view, event) {
    const mousePos = view.posAtCoords({
      left: event.clientX,
      top: event.clientY
    });
    if (!mousePos) return null;
    let { inside, pos } = mousePos;
    return inside >= 0 && cellAround(view.state.doc.resolve(inside)) || cellAround(view.state.doc.resolve(pos));
  }
  var columnResizingPluginKey = new PluginKey("tableColumnResizing");
  function tableEditing({ allowTableNodeSelection = false } = {}) {
    return new Plugin({
      key: tableEditingKey,
      state: {
        init() {
          return null;
        },
        apply(tr, cur) {
          const set = tr.getMeta(tableEditingKey);
          if (set != null) return set == -1 ? null : set;
          if (cur == null || !tr.docChanged) return cur;
          const { deleted, pos } = tr.mapping.mapResult(cur);
          return deleted ? null : pos;
        }
      },
      props: {
        decorations: drawCellSelection,
        handleDOMEvents: { mousedown: handleMouseDown$1 },
        createSelectionBetween(view) {
          return tableEditingKey.getState(view.state) != null ? view.state.selection : null;
        },
        handleTripleClick: handleTripleClick2,
        handleKeyDown: handleKeyDown2,
        handlePaste
      },
      appendTransaction(_, oldState, state) {
        return normalizeSelection(state, fixTables(state, oldState), allowTableNodeSelection);
      }
    });
  }

  // src/style.js
  function parseStyle(text) {
    const decls = [];
    let current = "";
    let quote = null;
    let depth = 0;
    const flush2 = () => {
      const part = current.trim();
      current = "";
      if (!part) return true;
      const colon = part.indexOf(":");
      if (colon <= 0) return false;
      const prop = part.slice(0, colon).trim().toLowerCase();
      const value = part.slice(colon + 1).trim();
      if (!/^-?[a-z][a-z-]*$/.test(prop) || !value) return false;
      decls.push([prop, value]);
      return true;
    };
    const src = String(text || "");
    for (let i2 = 0; i2 < src.length; i2++) {
      const ch = src[i2];
      if (quote) {
        if (ch == quote) quote = null;
      } else if (ch == '"' || ch == "'") {
        quote = ch;
      } else if (ch == "(") {
        depth++;
      } else if (ch == ")") {
        if (depth) depth--;
      } else if (ch == ";" && !depth) {
        if (!flush2()) return null;
        continue;
      }
      current += ch;
    }
    if (quote || depth) return null;
    if (!flush2()) return null;
    return decls;
  }
  function formatStyle(decls) {
    return decls.map(([prop, value]) => prop + ": " + value + ";").join(" ");
  }
  function getStyleProp(decls, prop) {
    for (let i2 = decls.length - 1; i2 >= 0; i2--) if (decls[i2][0] == prop) return decls[i2][1];
    return null;
  }
  function setStyleProp(decls, prop, value) {
    const out = [];
    let placed = false;
    decls.forEach((decl) => {
      if (decl[0] != prop) return out.push(decl);
      if (!placed && value != null) out.push([prop, value]);
      placed = true;
    });
    if (!placed && value != null) out.push([prop, value]);
    return out;
  }
  function extraWithStyle(extra, prop, value, alsoRemove) {
    const attrs = Object.assign({}, extra || {});
    const decls = parseStyle(attrs.style);
    if (!decls) return void 0;
    const next = setStyleProp(decls, prop, value);
    if (next.length) attrs.style = formatStyle(next);
    else delete attrs.style;
    (alsoRemove || []).forEach((name) => delete attrs[name]);
    return Object.keys(attrs).length ? attrs : null;
  }
  function styleOfExtra(extra) {
    return extra && parseStyle(extra.style) || [];
  }
  var TEXT_STYLE_PROPS = {
    color: "color",
    "background-color": "background",
    "font-size": "fontSize"
  };
  var BLOCK_STYLE_PROPS = ["text-align", "margin-left"];
  var FORMAT_PROPS = [...Object.keys(TEXT_STYLE_PROPS), ...BLOCK_STYLE_PROPS];
  var WRAPPER_PROPS = [...FORMAT_PROPS, "font-family", "font-weight", "font-style"];
  function appliedStyle(text) {
    const inert = document.createElement("template").content.ownerDocument;
    const probe = inert.createElement("div");
    probe.style.cssText = text || "";
    return Array.from(probe.style, (prop) => [prop, probe.style.getPropertyValue(prop)]);
  }
  function appliesOnly(text, props) {
    return appliedStyle(text).every(([prop]) => props.includes(prop));
  }
  var ALIGNMENTS = ["left", "center", "right", "justify"];
  var ATTR_NAME = /^[a-zA-Z_:][-a-zA-Z0-9_:.]*$/;
  function wrapperAttrs(extra) {
    const attrs = /* @__PURE__ */ Object.create(null);
    if (!extra || typeof extra != "object" || Array.isArray(extra)) return attrs;
    for (const name of Object.keys(extra)) {
      const value = extra[name];
      if (ATTR_NAME.test(name) && typeof value == "string") attrs[name] = value;
    }
    return attrs;
  }
  function wrapperDirection(extra) {
    const dir = String(extra && extra.dir || "").toLowerCase();
    return dir == "rtl" || dir == "ltr" ? dir : null;
  }
  function wrapperStyle(extra) {
    const decls = appliedStyle(extra && extra.style).filter(
      ([prop]) => WRAPPER_PROPS.includes(prop)
    );
    if (!extra || getStyleProp(decls, "text-align")) return decls;
    const align = String(extra.align || "").toLowerCase();
    if (ALIGNMENTS.includes(align)) decls.push(["text-align", align]);
    else if (wrapperDirection(extra) == "rtl") decls.push(["text-align", "right"]);
    return decls;
  }
  var FROM_START = ["start", "initial", "inherit", "unset", "revert", "revert-layer"];
  function wrapperAlignment(extra) {
    const rtl = wrapperDirection(extra) == "rtl";
    let align = getStyleProp(wrapperStyle(extra), "text-align");
    if (FROM_START.includes(align)) align = rtl ? "right" : "left";
    else if (align == "end") align = rtl ? "left" : "right";
    return ALIGNMENTS.includes(align) ? align : null;
  }
  function textStyleFromCSS(text) {
    const decls = parseStyle(text);
    if (!decls || !decls.length) return null;
    const attrs = { color: null, background: null, fontSize: null };
    for (const [prop, value] of decls) {
      const name = TEXT_STYLE_PROPS[prop];
      if (!name || attrs[name] != null || /!\s*important/i.test(value)) return null;
      attrs[name] = value;
    }
    return attrs;
  }
  var SIZE_KEYWORDS = [
    "xx-small",
    "x-small",
    "small",
    "medium",
    "large",
    "x-large",
    "xx-large",
    "smaller",
    "larger"
  ];
  function normalizeFontSize(text) {
    const value = String(text || "").trim().toLowerCase();
    if (SIZE_KEYWORDS.indexOf(value) >= 0) return value;
    const m = /^(\d{1,4}(?:\.\d{1,3})?)\s*(px|pt|em|rem|%)?$/.exec(value);
    if (!m || +m[1] == 0) return null;
    return m[1] + (m[2] || "px");
  }
  function normalizeColor(text) {
    const value = String(text || "").trim();
    return /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : null;
  }

  // src/schema.js
  var render = { raw: false };
  var GENERIC_BLOCK_TAGS = [
    "div",
    "center",
    "section",
    "article",
    "aside",
    "header",
    "footer",
    "nav",
    "main",
    "figure",
    "figcaption",
    "address"
  ];
  var GENERIC_INLINE_TAGS = [
    "span",
    "font",
    "small",
    "big",
    "tt",
    "kbd",
    "samp",
    "cite",
    "abbr",
    "acronym",
    "q",
    "mark",
    "ins",
    "del",
    "dfn",
    "var",
    "bdo",
    "bdi",
    "time",
    "data",
    "nobr",
    // Unlinked anchors (<a name>) and styled variants of the modeled marks.
    "a",
    "em",
    "i",
    "strong",
    "b",
    "u",
    "s",
    "strike",
    "code",
    "sub",
    "sup"
  ];
  var BLOCK_SET = new Set(GENERIC_BLOCK_TAGS);
  var INLINE_SET = new Set(GENERIC_INLINE_TAGS);
  var EVENT_ATTR = /^on/i;
  var UNSAFE_VALUE = /(?:jscript|livescript|javascript|vbscript|^about|data):/i;
  function safeForView(value) {
    return !UNSAFE_VALUE.test(String(value).replace(/[\s\x0b\x00]+/g, ""));
  }
  function viewAttr(attrs, name, value) {
    if (render.raw || safeForView(value)) attrs[name] = value;
    return attrs;
  }
  function withExtra(attrs, extra) {
    if (extra) {
      Object.keys(extra).forEach((name) => {
        if (!render.raw && (EVENT_ATTR.test(name) || !safeForView(extra[name]))) return;
        if (!Object.prototype.hasOwnProperty.call(attrs, name)) {
          Object.defineProperty(attrs, name, {
            value: extra[name],
            enumerable: true,
            configurable: true,
            writable: true
          });
        }
      });
    }
    return attrs;
  }
  function readExtra(dom) {
    const raw = dom.getAttribute("data-dw-x");
    if (!raw) return null;
    try {
      const extra = JSON.parse(raw);
      return extra && typeof extra == "object" && Object.keys(extra).length ? extra : null;
    } catch (e) {
      return null;
    }
  }
  function extraOf(dom) {
    return { extra: readExtra(dom) };
  }
  var PASTED_TABLE_ATTRS = [
    "class",
    "summary",
    "title",
    "dir",
    "lang",
    "frame",
    "rules",
    "border",
    "cellpadding",
    "cellspacing",
    "width",
    "height",
    "style",
    "bgcolor",
    "align",
    "valign"
  ];
  function tableExtra(dom) {
    const stashed = readExtra(dom);
    if (stashed) return stashed;
    const extra = {};
    PASTED_TABLE_ATTRS.forEach((name) => {
      if (dom.hasAttribute(name)) extra[name] = dom.getAttribute(name);
    });
    return Object.keys(extra).length ? extra : null;
  }
  function blockExtra(dom) {
    const stashed = readExtra(dom);
    if (stashed) return stashed;
    const decls = (parseStyle(dom.getAttribute("style")) || []).filter(
      ([prop]) => BLOCK_STYLE_PROPS.includes(prop)
    );
    const align = (dom.getAttribute("align") || "").trim().toLowerCase();
    if (ALIGNMENTS.includes(align) && !decls.some(([prop]) => prop == "text-align")) {
      decls.push(["text-align", align]);
    }
    return decls.length ? { style: formatStyle(decls) } : null;
  }
  var EXTRA = { extra: { default: null } };
  var BLOCK_CHILDREN = "address,article,aside,blockquote,center,details,div,dl,fieldset,figure,footer,form,h1,h2,h3,h4,h5,h6,header,hr,li,main,nav,ol,p,pre,section,table,ul";
  function alignedDivAttrs(dom) {
    if (!ALIGNMENTS.includes((dom.getAttribute("align") || "").trim().toLowerCase()))
      return false;
    if (Array.from(dom.attributes).some((a) => a.name.indexOf("data-dw-") == 0)) return false;
    if (dom.querySelector(BLOCK_CHILDREN)) return false;
    return { extra: blockExtra(dom) };
  }
  var SUMMARY_BLOCKS = "address,blockquote,center,div,h1,h2,h3,h4,h5,h6,li,ol,p,pre,ul";
  function withSummary(dom) {
    const copy2 = dom.cloneNode(true);
    const summary = Array.from(copy2.children).find((child) => child.localName == "summary") || copy2.ownerDocument.createElement("summary");
    summary.querySelectorAll(SUMMARY_BLOCKS).forEach((block) => block.replaceWith(...block.childNodes));
    copy2.insertBefore(summary, copy2.firstChild);
    return copy2;
  }
  var linkIdentities = 0;
  function newLinkIdentity() {
    return ++linkIdentities;
  }
  var drawnLinks = /* @__PURE__ */ new WeakMap();
  function userAttrs(dom) {
    const name = dom.getAttribute("name") || dom.getAttribute("user") || dom.getAttribute("comm");
    if (!name) return false;
    const ctype = dom.getAttribute("comm") ? "C" : "P";
    return { name, site: dom.getAttribute("site") || "", ctype };
  }
  function genericAttrs(allowed, fallback) {
    return (dom) => {
      const tag = dom.getAttribute("data-dw-tag");
      return { tag: allowed.has(tag) ? tag : fallback, extra: readExtra(dom) };
    };
  }
  function genericTag(node, allowed, fallback) {
    return allowed.has(node.attrs.tag) ? node.attrs.tag : fallback;
  }
  var nodes = {
    doc: { content: "block+" },
    // bare: a line of loose text in an html_mixed wrapper. The view keeps the
    // marker so copying and pasting it within the editor does too.
    paragraph: {
      attrs: { extra: { default: null }, bare: { default: false } },
      content: "inline*",
      group: "block",
      parseDOM: [
        {
          tag: "p[data-dw-bare]",
          getAttrs: (dom) => ({ extra: blockExtra(dom), bare: true })
        },
        { tag: "p", getAttrs: (dom) => ({ extra: blockExtra(dom) }) },
        { tag: "div[align]", getAttrs: alignedDivAttrs }
      ],
      toDOM(node) {
        const attrs = withExtra({}, node.attrs.extra);
        if (!node.attrs.bare) return ["p", attrs, 0];
        if (render.raw) return ["dw-bare", attrs, 0];
        attrs["data-dw-bare"] = "1";
        return ["p", attrs, 0];
      }
    },
    blockquote: {
      attrs: EXTRA,
      content: "block+",
      group: "block",
      defining: true,
      parseDOM: [{ tag: "blockquote", getAttrs: extraOf }],
      toDOM(node) {
        return ["blockquote", withExtra({}, node.attrs.extra), 0];
      }
    },
    horizontal_rule: {
      attrs: EXTRA,
      group: "block",
      parseDOM: [{ tag: "hr", getAttrs: extraOf }],
      toDOM(node) {
        return ["hr", withExtra({}, node.attrs.extra)];
      }
    },
    heading: {
      attrs: { level: { default: 2 }, extra: { default: null } },
      content: "inline*",
      group: "block",
      defining: true,
      parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({
        tag: "h" + level,
        getAttrs: (dom) => ({ level, extra: blockExtra(dom) })
      })),
      toDOM(node) {
        return ["h" + node.attrs.level, withExtra({}, node.attrs.extra), 0];
      }
    },
    code_block: {
      attrs: EXTRA,
      content: "text*",
      marks: "",
      group: "block",
      code: true,
      defining: true,
      parseDOM: [{ tag: "pre", preserveWhitespace: "full", getAttrs: extraOf }],
      toDOM(node) {
        return ["pre", withExtra({}, node.attrs.extra), ["code", 0]];
      }
    },
    // Dreamwidth cut tag. Rendered in-editor by CutView (nodeviews.js).
    // lead: it starts partway through the paragraph before it, which is the
    // visible start of that paragraph. tail: it ends partway through the
    // paragraph after it. See serialize.js, which splits and rejoins them.
    cut: {
      content: "block+",
      group: "block",
      defining: true,
      // leadSpace/tailSpace: a space at the join, which the paragraph
      // beside it can't hold at its edge.
      attrs: {
        text: { default: "" },
        lead: { default: false },
        tail: { default: false },
        leadSpace: { default: false },
        tailSpace: { default: false }
      },
      parseDOM: [
        {
          tag: "cut",
          getAttrs: (dom) => ({
            text: dom.getAttribute("text") || "",
            lead: dom.hasAttribute("data-dw-lead"),
            tail: dom.hasAttribute("data-dw-tail"),
            leadSpace: dom.getAttribute("data-dw-lead") == "space",
            tailSpace: dom.getAttribute("data-dw-tail") == "space"
          })
        },
        { tag: "lj-cut", getAttrs: (dom) => ({ text: dom.getAttribute("text") || "" }) },
        // FCKeditor-era representation
        { tag: "div.ljcut", getAttrs: (dom) => ({ text: dom.getAttribute("text") || "" }) }
      ],
      toDOM(node) {
        const attrs = {};
        if (node.attrs.text) attrs.text = node.attrs.text;
        if (node.attrs.lead) attrs["data-dw-lead"] = node.attrs.leadSpace ? "space" : "1";
        if (node.attrs.tail) attrs["data-dw-tail"] = node.attrs.tailSpace ? "space" : "1";
        return ["cut", attrs, 0];
      }
    },
    // A collapsible section. loose: the body was stored as blocks; otherwise
    // one plain paragraph is saved as the running text it was (serialize.js).
    // Pasted markup has real attributes, of which `open` is worth keeping.
    details: {
      attrs: { extra: { default: null }, loose: { default: false } },
      content: "details_summary block+",
      group: "block",
      definingForContent: true,
      parseDOM: [
        {
          tag: "details",
          contentElement: withSummary,
          getAttrs: (dom) => ({
            extra: readExtra(dom) || (dom.hasAttribute("open") ? { open: "" } : null),
            loose: dom.hasAttribute("data-dw-loose")
          })
        }
      ],
      toDOM(node) {
        const attrs = withExtra({}, node.attrs.extra);
        if (node.attrs.loose) attrs["data-dw-loose"] = "1";
        return ["details", attrs, 0];
      }
    },
    details_summary: {
      attrs: EXTRA,
      content: "inline*",
      defining: true,
      isolating: true,
      parseDOM: [{ tag: "summary", getAttrs: extraOf }],
      toDOM(node) {
        return ["summary", withExtra({}, node.attrs.extra), 0];
      }
    },
    // Dreamwidth user/journal link. serialize.js rewrites the conventionally
    // unclosed <user name="..."> into balanced <dw-user> elements before the
    // browser parses them, which is why dw-user appears here.
    user: {
      inline: true,
      group: "inline",
      atom: true,
      draggable: true,
      attrs: { name: {}, site: { default: "" }, ctype: { default: "P" } },
      parseDOM: [
        { tag: "dw-user", getAttrs: userAttrs },
        { tag: "user", getAttrs: userAttrs }
      ],
      toDOM(node) {
        const attrs = { name: node.attrs.name };
        if (node.attrs.site) attrs.site = node.attrs.site;
        return ["user", attrs];
      }
    },
    // Literal HTML block: edited as source text, emitted verbatim on export.
    // serialize.js captures unsupported block markup (tables, polls, embeds,
    // ...) into <dw-html-block> wrappers before parsing.
    html_block: {
      content: "text*",
      marks: "",
      group: "block",
      code: true,
      defining: true,
      isolating: true,
      parseDOM: [{ tag: "dw-html-block", preserveWhitespace: "full" }],
      toDOM() {
        return ["dw-html-block", 0];
      }
    },
    // <div>, <center>, ... whose content is inline (text, <br>, <span>, ...).
    html_textblock: {
      attrs: { tag: { default: "div" }, extra: { default: null } },
      content: "inline*",
      group: "block",
      parseDOM: [
        { tag: "dw-textblock", getAttrs: genericAttrs(BLOCK_SET, "div") }
      ],
      toDOM(node) {
        return [genericTag(node, BLOCK_SET, "div"), withExtra({}, node.attrs.extra), 0];
      }
    },
    // <div>, <center>, ... whose content is other blocks.
    html_container: {
      attrs: { tag: { default: "div" }, extra: { default: null } },
      content: "block+",
      group: "block",
      defining: true,
      parseDOM: [{ tag: "dw-block", getAttrs: genericAttrs(BLOCK_SET, "div") }],
      toDOM(node) {
        return [genericTag(node, BLOCK_SET, "div"), withExtra({}, node.attrs.extra), 0];
      }
    },
    // A <div> with loose lines among its blocks (see serialize.js). Isolating,
    // so editing at its edges can't split it in two or spill its lines out. It
    // stays when its contents are replaced, but text copied out of it doesn't
    // take it along.
    html_mixed: {
      attrs: { tag: { default: "div" }, extra: { default: null } },
      content: "block+",
      group: "block",
      definingAsContext: true,
      isolating: true,
      parseDOM: [{
        tag: "div[data-dw-mixed]",
        getAttrs: (dom) => ({
          tag: dom.getAttribute("data-dw-tag") == "center" ? "center" : "div",
          extra: wrapperAttrs(readExtra(dom))
        })
      }],
      // The live view and the clipboard; serialize.js draws it for export.
      // The live element gets formatting and direction only: an imported
      // class or attribute could hide it or stop it being edited. The rest
      // rides in data-dw-x, which copy and paste read.
      toDOM(node) {
        const extra = wrapperAttrs(node.attrs.extra);
        const attrs = { "data-dw-mixed": "1" };
        const decls = wrapperStyle(extra);
        if (node.attrs.tag == "center") {
          attrs["data-dw-tag"] = "center";
          if (!decls.some(([prop]) => prop == "text-align"))
            decls.push(["text-align", "center"]);
        }
        const style = formatStyle(decls);
        if (style) attrs.style = style;
        const dir = wrapperDirection(extra);
        if (dir) attrs.dir = dir;
        if (Object.keys(extra).length) attrs["data-dw-x"] = JSON.stringify(extra);
        return ["div", attrs, 0];
      }
    },
    // An empty inline element kept verbatim, e.g. <a name="top"></a>. Shown as
    // a small chip (nodeviews.js); exported through the raw-chunk placeholder.
    html_inline: {
      inline: true,
      group: "inline",
      atom: true,
      draggable: true,
      attrs: { html: { default: "" } },
      parseDOM: [
        { tag: "dw-raw-inline", getAttrs: (dom) => ({ html: dom.getAttribute("data-html") || "" }) }
      ],
      toDOM(node) {
        return ["dw-raw-inline", { "data-html": node.attrs.html }];
      }
    },
    image: {
      inline: true,
      group: "inline",
      draggable: true,
      attrs: {
        src: {},
        alt: { default: "" },
        title: { default: "" },
        width: { default: null },
        height: { default: null },
        extra: { default: null }
      },
      parseDOM: [
        {
          tag: "img[src]",
          getAttrs(dom) {
            return {
              src: dom.getAttribute("src"),
              alt: dom.getAttribute("alt") || "",
              title: dom.getAttribute("title") || "",
              width: dom.getAttribute("width"),
              height: dom.getAttribute("height"),
              extra: readExtra(dom)
            };
          }
        }
      ],
      toDOM(node) {
        const attrs = viewAttr({}, "src", node.attrs.src);
        if (node.attrs.alt) attrs.alt = node.attrs.alt;
        if (node.attrs.title) attrs.title = node.attrs.title;
        if (node.attrs.width) attrs.width = node.attrs.width;
        if (node.attrs.height) attrs.height = node.attrs.height;
        return ["img", withExtra(attrs, node.attrs.extra)];
      }
    },
    hard_break: {
      attrs: EXTRA,
      inline: true,
      group: "inline",
      selectable: false,
      parseDOM: [{ tag: "br", getAttrs: extraOf }],
      toDOM(node) {
        return ["br", withExtra({}, node.attrs.extra)];
      }
    },
    ordered_list: {
      content: "list_item+",
      group: "block",
      attrs: { start: { default: 1 }, extra: { default: null } },
      parseDOM: [
        {
          tag: "ol",
          getAttrs(dom) {
            return {
              start: dom.hasAttribute("start") ? +dom.getAttribute("start") : 1,
              extra: readExtra(dom)
            };
          }
        }
      ],
      toDOM(node) {
        const attrs = withExtra({}, node.attrs.extra);
        if (node.attrs.start != 1) attrs.start = node.attrs.start;
        return ["ol", attrs, 0];
      }
    },
    bullet_list: {
      attrs: EXTRA,
      content: "list_item+",
      group: "block",
      parseDOM: [{ tag: "ul", getAttrs: extraOf }],
      toDOM(node) {
        return ["ul", withExtra({}, node.attrs.extra), 0];
      }
    },
    // An item may start with something other than a paragraph (a nested list,
    // an HTML block), so don't insist on one.
    list_item: {
      attrs: EXTRA,
      content: "block+",
      defining: true,
      parseDOM: [{ tag: "li", getAttrs: extraOf }],
      toDOM(node) {
        return ["li", withExtra({}, node.attrs.extra), 0];
      }
    },
    text: { group: "inline" }
  };
  var tables = tableNodes({
    tableGroup: "block",
    cellContent: "block+",
    cellAttributes: {
      extra: {
        default: null,
        getFromDOM: tableExtra,
        setDOMAttr: (value, attrs) => withExtra(attrs, value)
      },
      loose: {
        default: false,
        getFromDOM: (dom) => dom.hasAttribute("data-dw-loose") || null,
        setDOMAttr: (value, attrs) => {
          if (value) attrs["data-dw-loose"] = "1";
        }
      }
    }
  });
  tables.table.attrs = EXTRA;
  tables.table.parseDOM = [{ tag: "table", getAttrs: (dom) => ({ extra: tableExtra(dom) }) }];
  tables.table.toDOM = (node) => ["table", withExtra({}, node.attrs.extra), ["tbody", 0]];
  tables.table_row.attrs = EXTRA;
  tables.table_row.parseDOM = [{ tag: "tr", getAttrs: (dom) => ({ extra: tableExtra(dom) }) }];
  tables.table_row.toDOM = (node) => ["tr", withExtra({}, node.attrs.extra), 0];
  Object.assign(nodes, tables);
  function textStyleAttrs(attr) {
    return (dom) => {
      const attrs = textStyleFromCSS(dom.getAttribute(attr));
      if (!attrs || attr != "style") return attrs || false;
      for (let node = dom.parentNode; node && node.nodeType == 1; node = node.parentNode) {
        if (node.localName != "span") continue;
        const outer = textStyleFromCSS(node.getAttribute("style"));
        if (!outer) continue;
        Object.keys(attrs).forEach((name) => {
          if (attrs[name] == null) attrs[name] = outer[name];
        });
      }
      return attrs;
    };
  }
  function textStyleCSS(attrs) {
    const decls = [];
    Object.keys(TEXT_STYLE_PROPS).forEach((prop) => {
      const value = attrs[TEXT_STYLE_PROPS[prop]];
      if (value) decls.push([prop, value]);
    });
    return formatStyle(decls);
  }
  var marks = {
    // <span>, <font>, <small>, <a name>, or a modeled tag that carried
    // attributes (<b class="x">). Listed first so it wraps the other marks, which
    // is the right nesting for an element that sat outside them. One that sat
    // inside a modeled mark (<strong><span style=...>) is an html_mark_inner,
    // listed last, so the stored nesting comes back the same -- otherwise a
    // normal-weight span inside <strong> would come out wrapping it, and bold.
    html_mark: {
      attrs: { tag: { default: "span" }, extra: { default: null } },
      excludes: "",
      parseDOM: [
        {
          tag: "dw-inline:not([data-dw-inner])",
          getAttrs: genericAttrs(INLINE_SET, "span")
        }
      ],
      toDOM(mark) {
        return [genericTag(mark, INLINE_SET, "span"), withExtra({}, mark.attrs.extra), 0];
      }
    },
    link: {
      attrs: {
        href: {},
        title: { default: null },
        extra: { default: null },
        identity: { default: null }
      },
      inclusive: false,
      parseDOM: [
        {
          tag: "a[href]",
          getAttrs(dom) {
            return {
              href: dom.getAttribute("href"),
              title: dom.getAttribute("title"),
              extra: readExtra(dom),
              identity: drawnLinks.get(dom) || newLinkIdentity()
            };
          }
        }
      ],
      toDOM(mark) {
        const attrs = viewAttr({}, "href", mark.attrs.href);
        if (mark.attrs.title) attrs.title = mark.attrs.title;
        const spec = ["a", withExtra(attrs, mark.attrs.extra), 0];
        if (render.raw) return spec;
        const drawn = DOMSerializer.renderSpec(document, spec);
        drawnLinks.set(drawn.dom, mark.attrs.identity);
        return drawn;
      }
    },
    // Sits inside links, so a colour applied to linked text shows (a link's
    // own colour would otherwise win), and outside the other marks.
    text_style: {
      attrs: {
        color: { default: null },
        background: { default: null },
        fontSize: { default: null }
      },
      parseDOM: [
        { tag: "dw-style", getAttrs: textStyleAttrs("data-style") },
        { tag: "span[style]", getAttrs: textStyleAttrs("style") }
      ],
      toDOM(mark) {
        const attrs = {};
        const css = textStyleCSS(mark.attrs);
        if (css && (render.raw || safeForView(css))) attrs.style = css;
        return ["span", attrs, 0];
      }
    },
    em: {
      parseDOM: [{ tag: "i" }, { tag: "em" }, { style: "font-style=italic" }],
      toDOM() {
        return ["em", 0];
      }
    },
    strong: {
      parseDOM: [
        { tag: "strong" },
        // Work around Google Docs et al. misusing <b> as a wrapper with
        // font-weight: normal (same trick as prosemirror-schema-basic).
        { tag: "b", getAttrs: (dom) => dom.style.fontWeight != "normal" && null },
        {
          style: "font-weight",
          getAttrs: (value) => /^(bold(er)?|[5-9]\d{2,})$/.test(value) && null
        }
      ],
      toDOM() {
        return ["strong", 0];
      }
    },
    underline: {
      parseDOM: [{ tag: "u" }, { style: "text-decoration=underline" }],
      toDOM() {
        return ["u", 0];
      }
    },
    strike: {
      parseDOM: [
        { tag: "s" },
        { tag: "strike" },
        { tag: "del" },
        { style: "text-decoration=line-through" }
      ],
      toDOM() {
        return ["s", 0];
      }
    },
    code: {
      parseDOM: [{ tag: "code" }],
      toDOM() {
        return ["code", 0];
      }
    },
    sub: {
      parseDOM: [{ tag: "sub" }],
      toDOM() {
        return ["sub", 0];
      }
    },
    sup: {
      parseDOM: [{ tag: "sup" }],
      toDOM() {
        return ["sup", 0];
      }
    },
    // See html_mark: the same thing, but nested inside the modeled marks.
    html_mark_inner: {
      attrs: { tag: { default: "span" }, extra: { default: null } },
      excludes: "",
      parseDOM: [
        { tag: "dw-inline[data-dw-inner]", getAttrs: genericAttrs(INLINE_SET, "span") }
      ],
      toDOM(mark) {
        return [genericTag(mark, INLINE_SET, "span"), withExtra({}, mark.attrs.extra), 0];
      }
    }
  };
  var schema = new Schema({ nodes, marks });

  // src/serialize.js
  var RAW_BLOCK_TAGS = /* @__PURE__ */ new Set([
    "table",
    "form",
    "iframe",
    "object",
    "embed",
    "style",
    "script",
    "noscript",
    "textarea",
    "select",
    "input",
    "button",
    "audio",
    "video",
    "canvas",
    "svg",
    "math",
    "map",
    "dl",
    "fieldset",
    "marquee",
    "poll",
    "lj-poll",
    "site-embed",
    "lj-embed",
    "lj-raw",
    "raw-code"
  ]);
  var KNOWN_BLOCK_TAGS = /* @__PURE__ */ new Set([
    "p",
    "blockquote",
    "hr",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "pre",
    "ol",
    "ul",
    "li",
    "cut",
    "lj-cut",
    "details"
  ]);
  var GENERIC_BLOCK = new Set(GENERIC_BLOCK_TAGS);
  var MODELED_MARK_TAGS = /* @__PURE__ */ new Set([
    "em",
    "i",
    "strong",
    "b",
    "u",
    "s",
    "strike",
    "code",
    "sub",
    "sup"
  ]);
  var BLOCKISH = /* @__PURE__ */ new Set([
    ...KNOWN_BLOCK_TAGS,
    ...GENERIC_BLOCK_TAGS,
    ...RAW_BLOCK_TAGS,
    "summary"
  ]);
  var BLOCKISH_SELECTOR = Array.from(BLOCKISH).join(",");
  var INLINE_PARENTS = /* @__PURE__ */ new Set([
    ...GENERIC_INLINE_TAGS,
    "p",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "li",
    "summary",
    "a",
    "dw-textblock",
    "dw-inline",
    "dw-style",
    "dw-user"
  ]);
  var madeHere = "data-dw-made";
  function chooseMark(source) {
    const taken = /* @__PURE__ */ new Set();
    const marker = /data-dw-made(\d*)/gi;
    let match;
    while ((match = marker.exec(source)) !== null) taken.add(match[1]);
    let number = "";
    for (let i2 = 0; taken.has(number); i2++) number = String(i2);
    return madeHere = "data-dw-made" + number;
  }
  var SP = " \\t\\n\\f\\r";
  var ATTR_VALUE = `"[^"]*"|'[^']*'|[^${SP}>"'][^${SP}>]*(?![^${SP}>])|(?=>)`;
  var TAG_BODY = `(?:[${SP}/]|[^${SP}/>][^${SP}/>=]*(?![^${SP}/>=])(?:[${SP}]*=[${SP}]*(?:${ATTR_VALUE})|(?![${SP}]*=)))*`;
  function tagScan(...wanted) {
    return new RegExp(
      [
        // Comments, and what the browser reads as one.
        "<!--(?:-?>|[\\s\\S]*?(?:--!?>|$))",
        "<(?:[!?]|/(?![a-z]))[^>]*(?:>|$)",
        // Elements holding text rather than markup, closed or not.
        `<(script|style|textarea|xmp|title|iframe|noembed|noframes)(?![^${SP}/>])${TAG_BODY}>[\\s\\S]*?(?:</\\1(?![^${SP}/>])(?:${TAG_BODY}>|[\\s\\S]*$)|$)`,
        `<plaintext(?![^${SP}/>])[\\s\\S]*$`,
        ...wanted,
        // A tag never finished takes the rest.
        "</?[a-z][\\s\\S]*$"
      ].join("|"),
      "gi"
    );
  }
  var ANY_TAG = `</?[a-z][^${SP}/>]*(?![^${SP}/>])${TAG_BODY}>`;
  var USER_SCAN = tagScan(`<(user|lj)(?=[${SP}/>])(${TAG_BODY})>`, ANY_TAG);
  function balanceUserTags(html) {
    return html.replace(USER_SCAN, (m, raw, tag, attrs) => {
      if (!tag) return /^<\/(?:lj|user)>$/i.test(m) ? "" : m;
      return "<dw-user " + madeHere + '="' + tag.toLowerCase() + '"' + attrs.replace(/\/$/, "") + "></dw-user>";
    });
  }
  function balancePollTags(html) {
    return html.replace(
      /<((?:lj-)?poll-\d+)>/g,
      (m, tag) => '<dw-poll-ref data-dw-tag="' + tag + '"></dw-poll-ref>'
    );
  }
  var CUT_TAG = tagScan(`<(/?)(lj-)?cut(?![^${SP}/>])(${TAG_BODY})>`, ANY_TAG);
  var TABLE_SCAN = tagScan(`<(/?)([a-z][^${SP}/>]*)(?![^${SP}/>])${TAG_BODY}>`);
  var keptTables = [];
  function keepTablesWithStrayCuts(html) {
    const stack = [];
    const bad = [];
    const endCell = (t) => {
      if (t.inCell && t.cuts != 0) t.bad = true;
      t.inCell = false;
      t.cuts = 0;
    };
    let m;
    TABLE_SCAN.lastIndex = 0;
    while (m = TABLE_SCAN.exec(html)) {
      if (!m[3]) continue;
      const name = m[3].toLowerCase();
      const close2 = !!m[2];
      const t = stack[stack.length - 1];
      if (name == "table") {
        if (!close2) stack.push({ start: m.index, inCell: false, cuts: 0, bad: false });
        else if (t) {
          endCell(t);
          stack.pop();
          if (t.bad) bad.push([t.start, m.index + m[0].length]);
        }
      } else if (!t) {
        continue;
      } else if (name == "td" || name == "th") {
        endCell(t);
        if (!close2) t.inCell = true;
      } else if (name == "tr" || name == "tbody" || name == "thead" || name == "tfoot") {
        endCell(t);
      } else if (name == "cut" || name == "lj-cut") {
        if (!t.inCell) t.bad = true;
        else if ((t.cuts += close2 ? -1 : 1) < 0) t.bad = true;
      }
    }
    stack.forEach((t) => {
      endCell(t);
      if (t.bad) bad.push([t.start, html.length]);
    });
    bad.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    let out = "";
    let at = 0;
    bad.forEach(([start, end]) => {
      if (start < at) return;
      out += html.slice(at, start);
      out += "<dw-kept-table " + madeHere + '="" data-key="' + keptTables.length + '">';
      out += "</dw-kept-table>";
      keptTables.push(html.slice(start, end));
      at = end;
    });
    return out + html.slice(at);
  }
  function markCutTags(html) {
    return html.replace(CUT_TAG, (m, raw, close2, lj, attrs) => {
      if (raw || attrs === void 0) return m;
      const tag = (lj || "") + "cut";
      if (close2) return '<dw-cut-close data-dw-tag="' + tag + '"></dw-cut-close>';
      return '<dw-cut-open data-dw-tag="' + tag + '" data-dw-attrs="' + attrs.replace(/&/g, "&amp;").replace(/"/g, "&quot;") + '"></dw-cut-open>';
    });
  }
  function isParagraph(node) {
    return !!node && node.nodeType == 1 && node.localName == "p";
  }
  function hasContent(node) {
    return Array.from(node.childNodes).some(
      (child) => child.nodeType == 1 ? true : child.nodeType == 3 && /[^ \t\n\r\f]/.test(child.data)
    );
  }
  function edgeSpace(el, atEnd) {
    return (atEnd ? /[ \t\n\r\f]$/ : /^[ \t\n\r\f]/).test(el.textContent);
  }
  function setJoin(cut, side, para) {
    cut.setAttribute("data-dw-" + side, edgeSpace(para, side == "lead") ? "space" : "1");
  }
  function childOf(ancestor, node) {
    while (node && node.parentNode != ancestor) node = node.parentNode;
    return node;
  }
  function cutFromMarker(marker) {
    const tpl = document.createElement("template");
    tpl.innerHTML = "<" + marker.getAttribute("data-dw-tag") + marker.getAttribute("data-dw-attrs") + ">";
    const parsed = tpl.content.firstChild;
    const cut = marker.ownerDocument.createElement("cut");
    if (parsed && parsed.nodeType == 1)
      Array.from(parsed.attributes).forEach((a) => {
        if (a.name.indexOf("data-dw-") == 0) return;
        try {
          cut.setAttribute(a.name, a.value);
        } catch (e) {
        }
      });
    return cut;
  }
  var splitByCut = /* @__PURE__ */ new WeakSet();
  function pairCutMarkers(root) {
    const pairs = [];
    const stack = [];
    root.querySelectorAll("dw-cut-open, dw-cut-close").forEach((m) => {
      if (m.localName == "dw-cut-open") stack.push(m);
      else if (stack.length) pairs.push([stack.pop(), m]);
      else m.remove();
    });
    while (stack.length) {
      const end = root.ownerDocument.createElement("dw-cut-close");
      root.appendChild(end);
      pairs.push([stack.pop(), end]);
    }
    pairs.forEach(([open, close2]) => {
      const cut = cutFromMarker(open);
      const range = root.ownerDocument.createRange();
      range.setStartAfter(open);
      range.setEndBefore(close2);
      const ancestor = range.commonAncestorContainer;
      const contents = range.extractContents();
      cut.appendChild(contents);
      if (ancestor.nodeType == 1 && /^[ou]l$/.test(ancestor.localName)) {
        const items = Array.from(cut.childNodes);
        if (items.some((n) => n.nodeType == 1 && n.localName == "li")) {
          const list = ancestor.cloneNode(false);
          items.forEach((n) => list.appendChild(n));
          cut.appendChild(list);
        }
      }
      if (open.parentNode == close2.parentNode) {
        open.replaceWith(cut);
        close2.remove();
        return;
      }
      const before = childOf(ancestor, open);
      const after = childOf(ancestor, close2);
      ancestor.insertBefore(cut, before.nextSibling);
      [cut, before, after].forEach((node) => node && splitByCut.add(node));
      open.remove();
      close2.remove();
      if (isParagraph(before)) {
        if (hasContent(before)) setJoin(cut, "lead", before);
        else before.remove();
      }
      if (after && isParagraph(after)) {
        if (hasContent(after)) setJoin(cut, "tail", after);
        else after.remove();
      }
      [cut.firstChild, cut.lastChild].forEach((piece) => {
        if (isParagraph(piece) && !hasContent(piece) && cut.childNodes.length > 1) piece.remove();
      });
    });
  }
  function liftCut(cut) {
    const parent = cut.parentNode;
    if (isParagraph(parent)) {
      const tail2 = parent.cloneNode(false);
      while (cut.nextSibling) tail2.appendChild(cut.nextSibling);
      parent.after(cut);
      cut.after(tail2);
      if (hasContent(parent)) setJoin(cut, "lead", parent);
      else {
        const prev = parent.previousElementSibling;
        if (prev && prev.localName == "cut") prev.removeAttribute("data-dw-tail");
        parent.remove();
      }
      if (hasContent(tail2)) setJoin(cut, "tail", tail2);
      else tail2.remove();
      return;
    }
    if (cut.hasAttribute("data-dw-lead") || cut.hasAttribute("data-dw-tail")) return;
    const run2 = (step) => {
      const nodes2 = [];
      for (let n = cut[step]; n && !isBlockish(n); n = n[step]) nodes2.push(n);
      return nodes2;
    };
    const before = run2("previousSibling").reverse();
    const after = run2("nextSibling");
    const wrap2 = (nodes2) => {
      const p = cut.ownerDocument.createElement("p");
      nodes2[0].before(p);
      nodes2.forEach((n) => p.appendChild(n));
      return hasContent(p) ? p : (p.replaceWith(...p.childNodes), null);
    };
    const lead = before.length && wrap2(before);
    const tail = after.length && wrap2(after);
    if (lead) setJoin(cut, "lead", lead);
    if (tail) setJoin(cut, "tail", tail);
  }
  function restoreUserTags(html) {
    const table = new RegExp(
      "<dw-kept-table " + madeHere + '="" data-key="(\\d+)"></dw-kept-table>',
      "g"
    );
    const user = new RegExp(
      "<dw-user " + madeHere + '="(user|lj)"(' + TAG_BODY + ")></dw-user>",
      "g"
    );
    return html.replace(table, (m, key2) => keptTables[+key2]).replace(user, (m, tag, attrs) => "<" + tag + attrs + ">").replace(
      /<dw-poll-ref data-dw-tag="((?:lj-)?poll-\d+)"><\/dw-poll-ref>/g,
      (m, tag) => "<" + tag + ">"
    ).replace(/(<cut\b[^>]*?) data-dw-(?:lead|tail)="[^"]*"/g, "$1").replace(/(<cut\b[^>]*?) data-dw-(?:lead|tail)="[^"]*"/g, "$1");
  }
  function rawBlock(html) {
    const block = document.createElement("dw-html-block");
    block.textContent = html;
    return block;
  }
  function rawInline(html) {
    const span = document.createElement("dw-raw-inline");
    span.setAttribute("data-html", html);
    return span;
  }
  function isBlockish(node) {
    if (node.nodeType != 1) return false;
    const tag = node.localName;
    if (BLOCKISH.has(tag)) return true;
    return tag.indexOf("dw-") == 0 && tag != "dw-user" && tag != "dw-inline" && tag != "dw-style" && tag != "dw-raw-inline";
  }
  function validAttrs(el) {
    for (let i2 = 0; i2 < el.attributes.length; i2++)
      if (!ATTR_NAME.test(el.attributes[i2].name)) return false;
    return true;
  }
  function allAttrs(el) {
    const attrs = /* @__PURE__ */ Object.create(null);
    for (const attr of Array.from(el.attributes)) attrs[attr.name] = attr.value;
    return attrs;
  }
  function stashAttrs(el, modeled) {
    const extra = /* @__PURE__ */ Object.create(null);
    Array.from(el.attributes).forEach((attr) => {
      if (modeled.indexOf(attr.name) >= 0) return;
      extra[attr.name] = attr.value;
      el.removeAttribute(attr.name);
    });
    if (Object.keys(extra).length) el.setAttribute("data-dw-x", JSON.stringify(extra));
  }
  function isEmpty2(el) {
    return !el.querySelector("*") && el.textContent == "";
  }
  function hasBlockDescendant(el) {
    return !!el.querySelector(BLOCKISH_SELECTOR);
  }
  function isSimplePre(el) {
    return Array.from(el.childNodes).every((child) => {
      if (child.nodeType == 3) return true;
      return child.nodeType == 1 && child.localName == "code" && child.attributes.length == 0 && Array.from(child.childNodes).every((c) => c.nodeType == 3);
    });
  }
  function classifyBlock(el) {
    return classifyNodes(Array.from(el.childNodes));
  }
  function classifyNodes(nodes2) {
    let blocks = 0;
    let inlines = 0;
    nodes2.forEach((child) => {
      if (child.nodeType == 3) {
        if (child.nodeValue.trim() != "") inlines++;
      } else if (child.nodeType == 1) {
        if (isBlockish(child)) blocks++;
        else inlines++;
      }
    });
    if (blocks && inlines) return "raw";
    return blocks ? "container" : "textblock";
  }
  function isModeledMark(el) {
    if (el.localName == "a") return el.hasAttribute("href");
    if (el.localName == "dw-style") return true;
    return MODELED_MARK_TAGS.has(el.localName) && el.attributes.length == 0;
  }
  function hasModeledAncestor(el) {
    for (let node = el.parentNode; node && node.nodeType == 1; node = node.parentNode) {
      if (isModeledMark(node)) return true;
      if (!INLINE_PARENTS.has(node.localName)) return false;
    }
    return false;
  }
  function canonicalAttrs(attrs) {
    return JSON.stringify(Object.keys(attrs).sort().map((name) => [name, attrs[name]]));
  }
  function nestsInEqual(el, inner) {
    const x = canonicalAttrs(allAttrs(el));
    for (let node = el.parentNode; node && node.nodeType == 1; node = node.parentNode) {
      let theirs = {};
      try {
        theirs = JSON.parse(node.getAttribute("data-dw-x") || "{}");
      } catch (e) {
      }
      if (node.localName == "dw-inline" && node.getAttribute("data-dw-tag") == el.localName && canonicalAttrs(theirs) == x && node.hasAttribute("data-dw-inner") == inner)
        return true;
    }
    return false;
  }
  function hasModeledDescendant(el) {
    return Array.from(el.querySelectorAll("*")).some(isModeledMark);
  }
  function toPlaceholder(el, placeholderTag, inner) {
    const placeholder = el.ownerDocument.createElement(placeholderTag);
    placeholder.setAttribute("data-dw-tag", el.localName);
    if (inner) placeholder.setAttribute("data-dw-inner", "1");
    const extra = allAttrs(el);
    if (Object.keys(extra).length) placeholder.setAttribute("data-dw-x", JSON.stringify(extra));
    while (el.firstChild) placeholder.appendChild(el.firstChild);
    el.replaceWith(placeholder);
    walk(placeholder);
  }
  function isTightCell(el) {
    return (el.localName == "td" || el.localName == "th") && !el.hasAttribute("data-dw-loose");
  }
  function replaceRaw(el, forceBlock) {
    const html = restoreUserTags(el.outerHTML);
    const parent = el.parentNode;
    const inline = !forceBlock && parent && parent.localName && (INLINE_PARENTS.has(parent.localName) || isTightCell(parent));
    el.replaceWith(inline ? rawInline(html) : rawBlock(html));
  }
  function isTextStyleSpan(el) {
    if (el.localName != "span" || el.attributes.length != 1 || !el.hasAttribute("style"))
      return false;
    if (!textStyleFromCSS(el.getAttribute("style"))) return false;
    if (el.querySelector("a[href]")) return false;
    for (let node = el.parentNode; node && node.nodeType == 1; node = node.parentNode) {
      const tag = node.localName;
      if (tag == "a" && node.hasAttribute("href")) continue;
      if (tag == "dw-style" || tag == "dw-inline" || isModeledMark(node)) return false;
      if (!INLINE_PARENTS.has(tag)) break;
    }
    return true;
  }
  var SPAN_VALUE = /^[1-9]\d{0,2}$/;
  function isBlank(node) {
    return node.nodeType == 3 && node.nodeValue.trim() == "";
  }
  function onlyChildren(el, tags) {
    return Array.from(el.childNodes).every(
      (child) => isBlank(child) || child.nodeType == 1 && tags.indexOf(child.localName) >= 0
    );
  }
  function spanOf(cell, name) {
    if (!cell.hasAttribute(name)) return 1;
    const value = cell.getAttribute(name).trim();
    return SPAN_VALUE.test(value) ? +value : 0;
  }
  var KEEPS_WHITESPACE = /white-space\s*:\s*(pre|pre-wrap|pre-line|break-spaces)\b/i;
  function styleText(el) {
    if (el.hasAttribute("style")) return el.getAttribute("style");
    try {
      return (JSON.parse(el.getAttribute("data-dw-x") || "{}") || {}).style || "";
    } catch (e) {
      return "";
    }
  }
  function keepsWhitespace(table) {
    const around = [];
    for (let node = table.parentNode; node && node.nodeType == 1; node = node.parentNode)
      around.push(node);
    return [table, ...table.querySelectorAll("*"), ...around].some(
      (el) => KEEPS_WHITESPACE.test(styleText(el))
    );
  }
  function tableRows(table) {
    if (!validAttrs(table) || !onlyChildren(table, ["tbody"]) || keepsWhitespace(table))
      return null;
    const bodies = Array.from(table.children);
    if (bodies.length != 1 || bodies[0].attributes.length) return null;
    const body = bodies[0];
    if (!onlyChildren(body, ["tr"])) return null;
    const rows = Array.from(body.children);
    if (!rows.length) return null;
    const grid = [];
    const seen = /* @__PURE__ */ new Map();
    const opensMixed = (cell) => openWrappers && !tableLoadsImages(table, seen) && holdsCellContent(cell);
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      if (!validAttrs(row) || !onlyChildren(row, ["td", "th"]) || !row.children.length)
        return null;
      grid[r] = grid[r] || [];
      let col = 0;
      for (const cell of Array.from(row.children)) {
        if (!validAttrs(cell)) return null;
        if (classifyBlock(cell) == "raw" && !opensMixed(cell)) return null;
        const colspan = spanOf(cell, "colspan");
        const rowspan = spanOf(cell, "rowspan");
        if (!colspan || !rowspan || r + rowspan > rows.length) return null;
        while (grid[r][col]) col++;
        for (let i2 = 0; i2 < rowspan; i2++) {
          grid[r + i2] = grid[r + i2] || [];
          for (let j = 0; j < colspan; j++) {
            if (grid[r + i2][col + j]) return null;
            grid[r + i2][col + j] = true;
          }
        }
        col += colspan;
      }
    }
    const width = grid[0].length;
    for (const line of grid) {
      if (line.length != width) return null;
      for (let c = 0; c < width; c++) if (!line[c]) return null;
    }
    return rows;
  }
  function visitTable(table) {
    const rows = tableRows(table);
    if (!rows) return replaceRaw(table, true);
    stashAttrs(table, []);
    rows.forEach((row) => {
      stashAttrs(row, []);
      Array.from(row.children).forEach((cell) => {
        const kind = classifyBlock(cell);
        const loose = kind != "textblock";
        stashAttrs(cell, ["colspan", "rowspan"]);
        if (cell.hasAttribute("colspan")) cell.setAttribute("colspan", spanOf(cell, "colspan"));
        if (cell.hasAttribute("rowspan")) cell.setAttribute("rowspan", spanOf(cell, "rowspan"));
        if (loose) cell.setAttribute("data-dw-loose", "1");
        if (kind == "raw") wrapLines(cell);
        else walk(cell);
      });
    });
  }
  function visitDetails(el) {
    const nodes2 = Array.from(el.childNodes);
    const summary = nodes2.find((node) => !isSpace(node) && node.nodeType != 8);
    if (!summary || summary.localName != "summary" || !validAttrs(summary) || hasBlockDescendant(summary))
      return replaceRaw(el, true);
    const body = nodes2.slice(nodes2.indexOf(summary) + 1);
    const kind = classifyNodes(body);
    if (kind == "raw") return replaceRaw(el, true);
    stashAttrs(el, []);
    stashAttrs(summary, []);
    walk(summary);
    if (kind == "container") {
      el.setAttribute("data-dw-loose", "1");
      body.filter((node) => node.nodeType == 1).forEach(visit);
    } else if (body.some((node) => !isSpace(node) && node.nodeType != 8)) {
      const paragraph = el.ownerDocument.createElement("p");
      body.forEach((node) => paragraph.appendChild(node));
      el.appendChild(paragraph);
      walk(paragraph);
    }
  }
  var WRAPPER_MARKS = /* @__PURE__ */ new Set(["b", "strong", "i", "em", "u", "s", "strike", "code", "sub", "sup"]);
  var WRAPPER_BLOCK = /^(?:p|h[1-6]|dw-bare)$/;
  var openWrappers = false;
  function isSpace(node) {
    return node.nodeType == 3 && !/[^ \t\n\r\f]/.test(node.data);
  }
  function isModeledUser(node) {
    const placeholder = node.localName == "dw-user";
    if (placeholder && !node.hasAttribute(madeHere) || node.firstChild) return false;
    let names = 0;
    const fits = Array.from(node.attributes).every((a) => {
      if (placeholder && a.name == madeHere) return true;
      if (/^(?:name|user|comm)$/.test(a.name)) names++;
      else if (a.name != "site") return false;
      return a.value !== "";
    });
    return fits && names == 1;
  }
  function isPlainLine(node) {
    var _a;
    if (node.nodeType == 3) return true;
    if (node.nodeType != 1) return false;
    if (node.dwInline !== void 0) {
      const piece = document.createElement("template");
      chooseMark(node.dwInline);
      piece.innerHTML = balanceUserTags(node.dwInline);
      return Array.from(piece.content.childNodes).every(isPlainLine);
    }
    const tag = node.localName;
    if (tag == "dw-user" || tag == "user") return isModeledUser(node);
    if ((tag == "sup" || tag == "sub") && ((_a = node.parentElement) == null ? void 0 : _a.closest("sup, sub"))) return false;
    if (tag == "br") return !node.attributes.length;
    if (tag == "a") {
      const fits = (a) => (a.name == "href" || a.name == "title" && a.value !== "") && safeForView(a.value);
      if (!node.hasAttribute("href") || !Array.from(node.attributes).every(fits)) return false;
    } else if (tag == "font") {
      const fits = (a) => /^(?:color|face|size)$/.test(a.name) && safeForView(a.value);
      if (!Array.from(node.attributes).every(fits)) return false;
    } else if (!(WRAPPER_MARKS.has(tag) && !node.attributes.length)) {
      if (!isTextStyleSpan(node)) return false;
      if (!appliesOnly(node.getAttribute("style"), Object.keys(TEXT_STYLE_PROPS))) return false;
    }
    return node.childNodes.length > 0 && Array.from(node.childNodes).every(isPlainLine);
  }
  function isLineBlock(node) {
    if (!WRAPPER_BLOCK.test(node.localName)) return false;
    const plain = Array.from(node.attributes).every((a) => {
      const decls = a.name == "style" && parseStyle(a.value);
      const fits = ([prop, value]) => BLOCK_STYLE_PROPS.includes(prop) && (prop != "text-align" || ALIGNMENTS.includes(value.toLowerCase()));
      return !!decls && decls.every(fits) && appliesOnly(a.value, BLOCK_STYLE_PROPS);
    });
    return plain && Array.from(node.childNodes).every(isPlainLine);
  }
  function breaksLine(el, atEnd) {
    for (let node = el; node; node = atEnd ? node.lastChild : node.firstChild)
      if (/^(?:br|p|h[1-6])$/.test(node.localName)) return true;
    return false;
  }
  function atLineBreak(cut, before) {
    const step = before ? "previousSibling" : "nextSibling";
    let near = cut[step];
    while (near && isSpace(near)) near = near[step];
    return !near || breaksLine(near, before) || breaksLine(cut, !before);
  }
  function breaksNoLine(el) {
    return el.hasAttribute("hidden") || (el.getAttribute("class") || "").split(/[ \t\n\f\r]+/).some((c) => HIDING_CLASS.test(c)) || appliedStyle(styleText(el)).some(([prop]) => prop == "display");
  }
  function isWrapperBlock(node) {
    if (isLineBlock(node)) return true;
    if (node.nodeType == 1 && breaksNoLine(node)) return false;
    const tag = node.localName;
    if (tag == "hr") return true;
    if (!/^(?:ul|ol|li|blockquote|div|center)$/.test(tag)) return false;
    const children = Array.from(node.childNodes).filter((child) => !isSpace(child));
    if (/^[ou]l$/.test(tag))
      return children.every((child) => child.localName == "li" && isWrapperBlock(child));
    if (tag == "li") {
      const list = children.findIndex((child) => /^[ou]l$/.test(child.localName));
      if (list > 0)
        return children.slice(0, list).every((c) => isPlainLine(c) || isWrapperBlock(c)) && children.slice(list).every((c) => /^[ou]l$/.test(c.localName) && isWrapperBlock(c));
      return children.every((child) => isPlainLine(child) || isWrapperBlock(child));
    }
    return children.every(isPlainLine) || children.every(isWrapperBlock);
  }
  function holdsCellContent(cell) {
    return Array.from(cell.childNodes).every(
      (child) => isWrapperBlock(child) || isPlainLine(child)
    );
  }
  function tableLoadsImages(table, seen) {
    if (!seen.has(table)) seen.set(table, loadsImages(table));
    return seen.get(table);
  }
  function isWrapperCut(cut) {
    return Array.from(cut.attributes).every((a) => a.name == "text") && hasContent(cut) && Array.from(cut.childNodes).every((child) => isWrapperBlock(child) || isPlainLine(child));
  }
  function followsCut(cut) {
    let prev = cut.previousSibling;
    while (prev && isSpace(prev)) prev = prev.previousSibling;
    return !!prev && prev.localName == "cut";
  }
  function holdsWrapperContent(el) {
    return Array.from(el.children).some(
      (child) => child.localName != "dw-bare" && isBlockish(child)
    ) && Array.from(el.childNodes).every(
      (child) => child.localName == "cut" ? !followsCut(child) && isWrapperCut(child) : isWrapperBlock(child) || isPlainLine(child)
    );
  }
  function isLoose(node) {
    if (node.nodeType == 3) return !isSpace(node);
    return node.nodeType == 1 && !isBlockish(node);
  }
  function isCutList(el) {
    if (!openWrappers || el.localName != "div" || el.parentNode.nodeType != 11) return false;
    const children = Array.from(el.childNodes);
    if (splitByCut.has(el) || children.some((child) => splitByCut.has(child))) return false;
    return children.some(
      (child) => child.localName == "cut" && Array.from(child.childNodes).some(isLoose)
    );
  }
  var NOT_IN_WRAPPER = /^(?:id|name|hidden|inert|popover|contenteditable)$|^on|^data-dw-/i;
  var HIDING_CLASS = /^(?:hide|invisible|display_none|ljhidden|ui-helper-hidden|reveal-modal(?:-bg)?|inactive-component|show-on-focus)$|^(?:hide|hidden|show|visible)-for-/;
  function refusedInWrapper(a) {
    if (NOT_IN_WRAPPER.test(a.name) || !safeForView(a.value)) return true;
    if (a.name == "style") return !appliesOnly(a.value, WRAPPER_PROPS);
    if (a.name == "dir") return !wrapperDirection({ dir: a.value });
    if (a.name == "class")
      return a.value.split(/[ \t\n\f\r]+/).some((name) => HIDING_CLASS.test(name));
    return false;
  }
  function isMixedWrapper(el) {
    if (!openWrappers || !/^(?:div|center)$/.test(el.localName) || el.parentNode.nodeType != 11)
      return false;
    if (Array.from(el.attributes).some(refusedInWrapper) || loadsImages(el)) return false;
    if (splitByCut.has(el) || keepsWhitespace(el) || !holdsWrapperContent(el)) return false;
    const children = Array.from(el.childNodes);
    if (children.some((child) => splitByCut.has(child))) return false;
    const cuts = children.filter((child) => child.localName == "cut");
    return cuts.every((cut) => atLineBreak(cut, true) && atLineBreak(cut, false));
  }
  function wrapLines(parent) {
    const lines = [];
    let line = null;
    Array.from(parent.childNodes).forEach((node) => {
      if (node.localName == "cut") {
        line = null;
      } else if (node.nodeType == 1 && isBlockish(node)) {
        line = null;
        visit(node);
      } else if (line || !isSpace(node)) {
        if (!line) {
          line = parent.ownerDocument.createElement("p");
          line.setAttribute("data-dw-bare", "1");
          parent.insertBefore(line, node);
          lines.push(line);
        }
        line.appendChild(node);
      }
    });
    lines.forEach(walk);
  }
  function openMixedWrapper(el) {
    Array.from(el.children).filter((child) => child.localName == "cut").forEach(wrapLines);
    wrapLines(el);
    const wrapper = el.ownerDocument.createElement("div");
    wrapper.setAttribute("data-dw-mixed", "1");
    wrapper.setAttribute("data-dw-tag", el.localName);
    const extra = allAttrs(el);
    if (Object.keys(extra).length) wrapper.setAttribute("data-dw-x", JSON.stringify(extra));
    while (el.firstChild) wrapper.appendChild(el.firstChild);
    el.replaceWith(wrapper);
  }
  var ABSOLUTE_SIZE = /^(?:xx?-small|small|medium|large|xx?-large|(?:\d*\.)?\d+(?:px|pt))$/i;
  var SIZE_NEUTRAL = new Set(
    "span font a b strong i em u s strike p div center blockquote ul ol li cut lj-cut".split(" ")
  );
  var USER_ICON = /^(?:(?:https?:)?\/\/(?:www\.)?dreamwidth\.org)?\/img\/silk\/identity\/[\w-]+\.png$/i;
  var STYLE_LOADS = /url\(|image-set\(|var\(|\\/i;
  function loadsImages(el) {
    return [el, ...el.querySelectorAll("*")].some(
      (node) => node.localName == "img" && (node.hasAttribute("srcset") || !USER_ICON.test(node.getAttribute("src") || "")) || node.hasAttribute("background") || STYLE_LOADS.test(node.getAttribute("style") || "")
    );
  }
  function spanSize(el) {
    if (el.localName != "span") return null;
    if (!el.attributes.length) return "";
    if (el.attributes.length != 1 || !el.hasAttribute("style")) return null;
    const style = textStyleFromCSS(el.getAttribute("style"));
    if (!style || style.color || style.background) return null;
    return ABSOLUTE_SIZE.test(style.fontSize) ? style.fontSize : null;
  }
  function setsSize(el) {
    const style = el.getAttribute("style") || "";
    if (/(?:^|;)\s*font\s*:/i.test(style)) return false;
    const size = getStyleProp(parseStyle(style) || [], "font-size");
    if (size !== null) return ABSOLUTE_SIZE.test(size);
    return el.localName == "font" && /^[1-7]$/.test(el.getAttribute("size") || "");
  }
  function inheritsSize(el) {
    return !el.hasAttribute("size") && !/(?:^|;)\s*font(?:-size)?\s*:/i.test(el.getAttribute("style") || "");
  }
  function needsPush(el) {
    return hasBlockDescendant(el) || Array.from(el.querySelectorAll("span")).some(
      (inner) => spanSize(inner) !== null
    );
  }
  function takesSize(el) {
    return SIZE_NEUTRAL.has(el.localName) && (inheritsSize(el) || setsSize(el));
  }
  function canPush(el) {
    return Array.from(el.querySelectorAll("*")).every(
      (inner) => !(isBlockish(inner) || hasBlockDescendant(inner)) || takesSize(inner)
    );
  }
  function pushSize(parent, size) {
    let run2 = null;
    Array.from(parent.childNodes).forEach((node) => {
      const element = node.nodeType == 1;
      const own = element ? spanSize(node) : null;
      if (element && (own !== null || isBlockish(node) || needsPush(node) && takesSize(node))) {
        run2 = null;
        let inner = own || (own === null && setsSize(node) ? "" : size);
        if (inner && /^[ou]l$/.test(node.localName)) {
          const style = (node.getAttribute("style") || "").replace(/[;\s]+$/, "");
          node.setAttribute("style", (style ? style + "; " : "") + "font-size: " + inner + ";");
          inner = "";
        }
        pushSize(node, inner);
        if (own !== null) {
          while (node.firstChild) parent.insertBefore(node.firstChild, node);
          node.remove();
        }
      } else if (size && !isSpace(node)) {
        if (!run2) {
          run2 = parent.ownerDocument.createElement("span");
          run2.setAttribute("style", "font-size: " + size + ";");
          parent.insertBefore(run2, node);
        }
        while (run2.nextSibling != node) run2.appendChild(run2.nextSibling);
        run2.appendChild(node);
      }
    });
  }
  function flattenFontSizes(el) {
    const size = spanSize(el);
    if (size === null || !needsPush(el) || !canPush(el))
      return Array.from(el.children).forEach(flattenFontSizes);
    const box = el.ownerDocument.createElement("div");
    el.replaceWith(box);
    box.appendChild(el);
    pushSize(box, "");
    while (box.firstChild) box.before(box.firstChild);
    box.remove();
  }
  var FONT_SIZES = [
    "x-small",
    "small",
    "medium",
    "large",
    "x-large",
    "xx-large",
    "xxx-large"
  ];
  var INHERITED_PROPS = ["color", "font-family", "font-size", "font-weight", "font-style"];
  function wrapperFormat(el) {
    const tag = el.localName;
    const attrs = Array.from(el.attributes);
    if (!attrs.length) {
      if (tag == "b" || tag == "strong") return [["font-weight", "bold"]];
      if (tag == "i" || tag == "em") return [["font-style", "italic"]];
    }
    if (tag == "span") {
      if (attrs.length != 1 || attrs[0].name != "style") return null;
      const decls2 = parseStyle(attrs[0].value);
      const fits = ([prop, value]) => INHERITED_PROPS.includes(prop) && !/!\s*important/i.test(value) && safeForView(value) && !STYLE_LOADS.test(value);
      return decls2 && decls2.length && decls2.every(fits) ? decls2 : null;
    }
    if (tag != "font" || !attrs.length) return null;
    const decls = [];
    for (const { name, value } of attrs) {
      if (name == "color" && /^(?:#[0-9a-f]{3}|#[0-9a-f]{6}|[a-z]+)$/i.test(value))
        decls.push(["color", value]);
      else if (name == "face" && /^[\w ,'-]+$/.test(value)) decls.push(["font-family", value]);
      else if (name == "size" && /^[1-7]$/.test(value))
        decls.push(["font-size", FONT_SIZES[value - 1]]);
      else return null;
    }
    const asCSS = ([prop, value]) => appliedStyle(prop + ": " + value).length > 0;
    return decls.every(asCSS) ? decls : null;
  }
  function isCutTag(node) {
    return node.localName == "cut" || node.localName == "lj-cut";
  }
  function takesFormat(block, decls) {
    if (!/^(?:p|div|center|blockquote|ul|ol)$/.test(block.localName)) return false;
    const own = parseStyle(block.getAttribute("style"));
    if (!own) return false;
    const asks = ([prop, value]) => decls.some(([p]) => p == prop) && /^(?:inherit|unset|revert)/i.test(value);
    if (own.some(asks)) return false;
    const sizes = decls.some(([prop]) => prop == "font-size");
    return !sizes || !own.some(([prop]) => prop == "font" || prop == "font-size");
  }
  function canHandDown(parent, decls) {
    return Array.from(parent.children).every((child) => {
      if (isCutTag(child)) return canHandDown(child, decls);
      if (isBlockish(child)) return takesFormat(child, decls);
      return !hasBlockDescendant(child);
    });
  }
  function handDown(parent, wrapper, decls) {
    let run2 = [];
    const endRun = () => {
      if (run2.some((n) => n.nodeType == 1 ? n.localName != "br" : !isSpace(n))) {
        const copy2 = wrapper.cloneNode(false);
        run2[0].before(copy2);
        run2.forEach((n) => copy2.appendChild(n));
      }
      run2 = [];
    };
    Array.from(parent.childNodes).forEach((node) => {
      if (isCutTag(node)) {
        endRun();
        handDown(node, wrapper, decls);
      } else if (node.nodeType == 1 && isBlockish(node)) {
        endRun();
        const own = parseStyle(node.getAttribute("style"));
        const added = decls.filter(([prop]) => getStyleProp(own, prop) === null);
        if (added.length) node.setAttribute("style", formatStyle(added.concat(own)));
      } else if (run2.length || !isSpace(node)) {
        run2.push(node);
      }
    });
    endRun();
  }
  function blocksUnder(parent) {
    return Array.from(parent.children).reduce(
      (n, child) => n + (isCutTag(child) ? blocksUnder(child) : isBlockish(child) ? 1 : 0),
      0
    );
  }
  function fitsDiv(el) {
    const isBlock = (n) => n.nodeType == 1 && isBlockish(n) && !isCutTag(n);
    return ["previousSibling", "nextSibling"].every((side) => {
      let outside = el[side];
      while (outside && isSpace(outside)) outside = outside[side];
      if (!outside || outside.localName == "br" || isBlock(outside)) return true;
      const before = side == "previousSibling";
      let inside = before ? el.firstChild : el.lastChild;
      while (inside && isSpace(inside)) inside = inside[before ? "nextSibling" : "previousSibling"];
      return !!inside && isBlock(inside);
    });
  }
  function pushWrappers(el) {
    Array.from(el.children).forEach(pushWrappers);
    const decls = wrapperFormat(el);
    if (!decls || !hasBlockDescendant(el) || !canHandDown(el, decls) || keepsWhitespace(el))
      return;
    if (blocksUnder(el) > 1) {
      if (!fitsDiv(el)) return;
      const box = el.ownerDocument.createElement("div");
      box.setAttribute("style", formatStyle(decls));
      while (el.firstChild) box.appendChild(el.firstChild);
      el.replaceWith(box);
      if (classifyBlock(box) == "raw" && !isMixedWrapper(box)) {
        while (box.firstChild) el.appendChild(box.firstChild);
        box.replaceWith(el);
      }
      return;
    }
    handDown(el, el, decls);
    while (el.firstChild) el.before(el.firstChild);
    el.remove();
  }
  function paragraphRuns(parent) {
    let run2 = [];
    const endRun = () => {
      while (run2.length && isSpace(run2[run2.length - 1])) run2.pop();
      const last = run2[run2.length - 1];
      if (last && last.localName == "br") {
        run2.pop();
        last.remove();
      }
      if (run2.some((n) => n.nodeType == 1 || n.nodeType == 3 && !isSpace(n))) {
        const p = parent.ownerDocument.createElement("p");
        run2[0].before(p);
        run2.forEach((n) => p.appendChild(n));
      }
      run2 = [];
    };
    Array.from(parent.childNodes).forEach((node) => {
      if (node.nodeType == 1 && isBlockish(node)) endRun();
      else if (run2.length || !isSpace(node)) run2.push(node);
    });
    endRun();
  }
  function asBlocks(source) {
    paragraphRuns(source);
    const blocks = source.ownerDocument.createDocumentFragment();
    while (source.firstChild) blocks.appendChild(source.firstChild);
    return blocks;
  }
  function linkInside(parent, link) {
    let run2 = null;
    Array.from(parent.childNodes).forEach((node) => {
      const holds = node.nodeType == 1 && (isBlockish(node) || hasBlockDescendant(node) || PARTS.test(node.localName) || /^t[dh]$/.test(node.localName));
      if (holds) {
        run2 = null;
        linkInside(node, link);
      } else if (run2 || !isSpace(node)) {
        if (!run2) {
          run2 = link.cloneNode(false);
          run2.removeAttribute("name");
          node.before(run2);
        }
        run2.appendChild(node);
      }
    });
  }
  function simplifyElement(el) {
    const tag = el.localName;
    if (tag == "table") {
      if (tableRows(el)) return;
      const out = el.ownerDocument.createDocumentFragment();
      Array.from(el.children).filter((child) => child.localName == "caption").forEach((caption) => out.appendChild(asBlocks(caption)));
      Array.from(el.rows).forEach(
        (row) => Array.from(row.cells).forEach((cell) => out.appendChild(asBlocks(cell)))
      );
      return el.replaceWith(out);
    }
    if (tag == "dl") {
      Array.from(el.querySelectorAll("dt, dd")).forEach((item) => {
        if (item.closest("dl") == el) item.replaceWith(asBlocks(item));
      });
      paragraphRuns(el);
      return el.replaceWith(...el.childNodes);
    }
    if (tag == "td" || tag == "th" || GENERIC_BLOCK.has(tag)) {
      if (classifyBlock(el) == "raw") paragraphRuns(el);
      return;
    }
    if (isBlockish(el) || tag.indexOf("dw-") == 0 || !hasBlockDescendant(el)) return;
    const raw = Array.from(el.querySelectorAll("*")).some(
      (inner) => inner.localName == "dw-kept-table" || RAW_BLOCK_TAGS.has(inner.localName) && !/^(?:table|dl)$/.test(inner.localName)
    );
    if (raw) return;
    if (tag == "a") {
      const name = el.getAttribute("name");
      if (name !== null) {
        const anchor = el.ownerDocument.createElement("a");
        anchor.setAttribute("name", name);
        el.before(anchor);
      }
      if (el.hasAttribute("href")) linkInside(el, el);
    }
    el.replaceWith(...el.childNodes);
  }
  var PARTS = /^(?:caption|colgroup|col|thead|tbody|tfoot|tr|dt|dd)$/;
  var KEPT = Array.from(RAW_BLOCK_TAGS).filter((tag) => tag != "table" && tag != "dl").concat("pre").join(",");
  function simplify(root) {
    Array.from(root.querySelectorAll("*")).reverse().forEach((el) => {
      if (el.parentNode && !PARTS.test(el.localName) && !el.closest(KEPT))
        simplifyElement(el);
    });
  }
  var PREVIEW_TAGS = new Set(
    "p div center blockquote br hr h1 h2 h3 h4 h5 h6 pre code ul ol li dl dt dd table caption thead tbody tfoot tr td th b strong i em u s strike sub sup small big".split(" ")
  );
  var PREVIEW_OPAQUE = /^(?:script|style|template|noscript|iframe|object|embed|form|input|select|textarea|button|audio|video|canvas|svg|math|map|poll|lj-poll|site-embed|lj-embed|lj-raw|raw-code|dw-poll-ref)$/;
  function previewHTML(source) {
    const tpl = document.createElement("template");
    const html = String(source || "");
    chooseMark(html);
    tpl.innerHTML = markCutTags(balanceUserTags(balancePollTags(html)));
    pairCutMarkers(tpl.content);
    let text = false;
    const make = (tag, className, content) => {
      const el = document.createElement(tag);
      if (className) el.className = className;
      if (content != null) el.textContent = content;
      return el;
    };
    const copy2 = (from2, into) => {
      from2.childNodes.forEach((node) => {
        if (node.nodeType == 3) {
          if (!isSpace(node)) text = true;
          return into.appendChild(document.createTextNode(node.data));
        }
        if (node.nodeType != 1) return;
        const tag = node.localName;
        if (PREVIEW_OPAQUE.test(tag)) {
          const name = tag == "dw-poll-ref" ? "poll" : tag;
          return into.appendChild(make("span", "dw-editor-preview-tag", "<" + name + ">"));
        }
        let to = into;
        if (tag == "img") {
          const alt = node.getAttribute("alt");
          into.appendChild(make("span", "dw-editor-preview-tag", alt || "<img>"));
          text = true;
        } else if (tag == "dw-user" || tag == "user" || tag == "lj") {
          const name = ["name", "user", "comm"].map((a) => node.getAttribute(a)).find(Boolean);
          into.appendChild(make("strong", null, name || ""));
          if (name) text = true;
        } else if (tag == "a" && node.hasAttribute("href")) {
          to = into.appendChild(make("span", "dw-editor-preview-link"));
        } else if (tag == "cut" || tag == "lj-cut") {
          to = into.appendChild(make("div", "dw-editor-preview-cut"));
        } else if (PREVIEW_TAGS.has(tag)) {
          to = into.appendChild(make(tag));
          ["colspan", "rowspan"].forEach((a) => {
            if (node.hasAttribute(a)) to.setAttribute(a, node.getAttribute(a));
          });
        }
        copy2(node, to);
      });
    };
    const out = document.createDocumentFragment();
    copy2(tpl.content, out);
    return text ? out : null;
  }
  function visit(el) {
    const tag = el.localName;
    if (tag == "dw-user" && el.hasAttribute(madeHere)) return;
    if (tag == "dw-kept-table" && el.hasAttribute(madeHere)) {
      el.replaceWith(rawBlock(restoreUserTags(keptTables[+el.getAttribute("data-key")])));
      return;
    }
    if (tag.indexOf("dw-") == 0) return replaceRaw(el);
    if (tag == "table") return visitTable(el);
    if (tag == "details") return validAttrs(el) ? visitDetails(el) : replaceRaw(el, true);
    if (RAW_BLOCK_TAGS.has(tag)) return replaceRaw(el, true);
    if (!validAttrs(el)) return replaceRaw(el);
    if (tag == "cut" || tag == "lj-cut" || tag == "div" && el.classList.contains("ljcut")) {
      if (tag == "cut") liftCut(el);
      walk(el);
      return;
    }
    if (KNOWN_BLOCK_TAGS.has(tag)) {
      if (tag == "pre" && !isSimplePre(el)) return replaceRaw(el, true);
      if (tag == "p") {
        const kids = Array.from(el.childNodes).filter((n) => !(n.nodeType == 3 && !/\S/.test(n.data)));
        if (kids.length == 1 && kids[0].nodeType == 1 && kids[0].localName == "br" && !kids[0].attributes.length)
          el.textContent = "";
      }
      stashAttrs(el, tag == "ol" ? ["start"] : []);
      walk(el);
      return;
    }
    if (tag == "br") {
      stashAttrs(el, []);
      return;
    }
    if (tag == "img") {
      if (!el.hasAttribute("src")) return replaceRaw(el);
      stashAttrs(el, ["src", "alt", "title", "width", "height"]);
      return;
    }
    if (tag == "a" && el.hasAttribute("name") && !el.textContent.trim() && // (A line break or image can carry the mark itself.)
    !el.querySelector("img, br, dw-user, user")) {
      const inLine = [el.previousSibling, el.nextSibling].some(
        (n) => n && (n.nodeType == 3 ? !isSpace(n) : n.nodeType == 1 && !isBlockish(n))
      );
      return inLine ? el.replaceWith(rawInline(restoreUserTags(el.outerHTML))) : replaceRaw(el);
    }
    if (tag == "a" && el.hasAttribute("href")) {
      if (hasBlockDescendant(el)) return replaceRaw(el);
      stashAttrs(el, ["href", "title"]);
      walk(el);
      return;
    }
    if (MODELED_MARK_TAGS.has(tag) && el.attributes.length == 0) {
      if (hasBlockDescendant(el)) return replaceRaw(el);
      walk(el);
      return;
    }
    if (GENERIC_INLINE_TAGS.indexOf(tag) >= 0) {
      if (isEmpty2(el) || hasBlockDescendant(el)) return replaceRaw(el);
      const inside = hasModeledAncestor(el);
      if (inside && hasModeledDescendant(el)) return replaceRaw(el);
      if (isTextStyleSpan(el)) {
        const placeholder = el.ownerDocument.createElement("dw-style");
        placeholder.setAttribute("data-style", el.getAttribute("style"));
        while (el.firstChild) placeholder.appendChild(el.firstChild);
        el.replaceWith(placeholder);
        walk(placeholder);
        return;
      }
      if (nestsInEqual(el, inside)) return replaceRaw(el);
      toPlaceholder(el, "dw-inline", inside);
      return;
    }
    if (GENERIC_BLOCK.has(tag)) {
      const kind = classifyBlock(el);
      if ((kind == "raw" || isCutList(el)) && isMixedWrapper(el)) return openMixedWrapper(el);
      if (kind == "raw") return replaceRaw(el, true);
      toPlaceholder(el, kind == "container" ? "dw-block" : "dw-textblock");
      return;
    }
    replaceRaw(el);
  }
  function walk(parent) {
    Array.from(parent.childNodes).forEach((child) => {
      if (child.nodeType == 1) visit(child);
    });
  }
  var URL_RE = /(https?:\/\/[^\s'"<>]+[a-zA-Z0-9_/&=-])/g;
  var MENTION_RE = /(^|[^\w/])@([\w-]+)(?:\.([\w.-]*[\w-]))?(?=$|\W)/gm;
  function userPlaceholder(name, site) {
    const el = document.createElement("dw-user");
    el.setAttribute("name", name);
    if (site) el.setAttribute("site", site);
    return el;
  }
  function mentionsIn(text, sites, out) {
    let last = 0;
    let m;
    MENTION_RE.lastIndex = 0;
    while (m = MENTION_RE.exec(text)) {
      const site = m[3] ? m[3].toLowerCase() : "";
      if (site && !(sites && sites.indexOf(site) >= 0)) continue;
      const start = m.index + m[1].length;
      if (start > last) out.push(document.createTextNode(text.slice(last, start)));
      out.push(userPlaceholder(m[2], site));
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push(document.createTextNode(text.slice(last)));
  }
  function casualPieces(text, opts, inLink, inCode) {
    const pieces = [];
    if (opts.links && !inLink) {
      let last = 0;
      let m;
      URL_RE.lastIndex = 0;
      while (m = URL_RE.exec(text)) {
        if (m.index > last) pieces.push({ text: text.slice(last, m.index) });
        pieces.push({ url: m[1] });
        last = m.index + m[1].length;
      }
      if (last < text.length) pieces.push({ text: text.slice(last) });
    } else {
      pieces.push({ text });
    }
    const out = [];
    pieces.forEach((piece) => {
      if (piece.url) {
        const a = document.createElement("a");
        a.setAttribute("href", piece.url);
        a.textContent = piece.url;
        out.push(a);
      } else if (opts.mentions && !inLink && !inCode) {
        mentionsIn(piece.text, opts.sites, out);
      } else {
        out.push(document.createTextNode(piece.text));
      }
    });
    return out;
  }
  function casualText(textNode, opts, inLink, inCode) {
    const text = textNode.nodeValue;
    if (!/\n/.test(text) && !(opts.links && text.indexOf("http") >= 0) && text.indexOf("@") < 0)
      return;
    if (text.trim() == "") {
      const prev = textNode.previousSibling;
      const next = textNode.nextSibling;
      if (!prev || !next || isBlockish(prev) || isBlockish(next)) return;
    }
    const frag = document.createDocumentFragment();
    text.split(/\r?\n/).forEach((line, i2) => {
      if (i2 > 0) frag.appendChild(document.createElement("br"));
      if (line)
        casualPieces(line, opts, inLink, inCode).forEach((node) => frag.appendChild(node));
    });
    textNode.replaceWith(frag);
  }
  var TABLE_PARTS = /* @__PURE__ */ new Set(["table", "tbody", "tr"]);
  function casualWalk(parent, opts, inLink, inCode) {
    Array.from(parent.childNodes).forEach((child) => {
      if (child.nodeType == 3) {
        if (!TABLE_PARTS.has(parent.localName)) casualText(child, opts, inLink, inCode);
      } else if (child.nodeType == 1) {
        const tag = child.localName;
        if (tag == "pre" || tag == "dw-html-block" || tag == "dw-raw-inline") return;
        casualWalk(child, opts, inLink || tag == "a", inCode || tag == "code");
      }
    });
  }
  function prepareImport(html, opts) {
    let source = String(html == null ? "" : html);
    if (opts.casual) source = source.replace(/\s+$/, "");
    const tpl = document.createElement("template");
    keptTables = [];
    splitByCut = /* @__PURE__ */ new WeakSet();
    openWrappers = !opts.casual;
    chooseMark(source);
    tpl.innerHTML = markCutTags(keepTablesWithStrayCuts(balanceUserTags(balancePollTags(source))));
    pairCutMarkers(tpl.content);
    const inert = () => Array.from(tpl.content.children).filter((el) => opts.convert || !loadsImages(el));
    inert().forEach(flattenFontSizes);
    inert().forEach(pushWrappers);
    if (opts.convert) simplify(tpl.content);
    walk(tpl.content);
    if (opts.casual) casualWalk(tpl.content, opts.casual, false, false);
    return tpl;
  }
  function importHTML(schema2, html, opts) {
    const tpl = prepareImport(html, opts || {});
    return DOMParser.fromSchema(schema2).parse(tpl.content);
  }
  function importPastedHTML(html) {
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const styled = Array.from(tpl.content.children).filter(
      (el) => /^(?:div|center)$/.test(el.localName) && (el.hasAttribute("style") || el.hasAttribute("align")) && !(el.localName == "div" && el.attributes.length == 1 && alignedDivAttrs(el))
    );
    if (!styled.length) return html;
    styled.forEach((el) => {
      el.replaceWith(prepareImport(el.outerHTML, {}).content);
    });
    return tpl.innerHTML;
  }
  function unwrapTightListItems(root) {
    root.querySelectorAll("li").forEach((li) => {
      const first = li.firstElementChild;
      if (!first || first.tagName != "P" || first.attributes.length) return;
      const rest = Array.from(li.children).slice(1);
      if (!rest.every((el) => el.tagName == "UL" || el.tagName == "OL")) return;
      while (first.firstChild) li.insertBefore(first.firstChild, first);
      li.removeChild(first);
    });
  }
  function unwrapTightCells(root) {
    root.querySelectorAll("td, th").forEach((cell) => {
      if (cell.hasAttribute("data-dw-loose")) {
        cell.removeAttribute("data-dw-loose");
        return;
      }
      const first = cell.firstElementChild;
      if (cell.childNodes.length != 1 || !first || first.tagName != "P" || first.attributes.length)
        return;
      while (first.firstChild) cell.insertBefore(first.firstChild, first);
      cell.removeChild(first);
    });
  }
  function unwrapTightDetails(root) {
    root.querySelectorAll("details").forEach((details) => {
      if (details.hasAttribute("data-dw-loose")) {
        details.removeAttribute("data-dw-loose");
        return;
      }
      const body = details.children[1];
      if (details.children.length != 2 || body.tagName != "P" || body.attributes.length) return;
      while (body.firstChild) details.insertBefore(body.firstChild, body);
      body.remove();
    });
  }
  function staysLoose(el, root, holds) {
    const parent = el.parentNode;
    const cell = /^t[dh]$/.test(parent.localName);
    const wrapper = parent.localName == "cut" ? parent.parentNode : parent;
    if (!cell && (!wrapper.dwMixed || wrapper.parentNode != root)) return false;
    if (el.attributes.length || !el.childNodes.length) return false;
    const alone = wrapper == parent && wrapper.childNodes.length == 1;
    if (!alone) {
      if (!holds.has(wrapper))
        holds.set(
          wrapper,
          cell ? holdsCellContent(wrapper) && !tableLoadsImages(wrapper.closest("table"), holds) : holdsWrapperContent(wrapper)
        );
      if (!holds.get(wrapper)) return false;
    }
    return [true, false].every((before) => {
      const near = before ? el.previousElementSibling : el.nextElementSibling;
      if (!near) return true;
      if (near.localName == "cut")
        return breaksLine(el, !before) || breaksLine(near, before);
      return near.localName != "dw-bare";
    });
  }
  function unwrapBare(root) {
    const bare = Array.from(root.querySelectorAll("dw-bare"));
    const holds = /* @__PURE__ */ new Map();
    const loose = new Set(bare.filter((el) => staysLoose(el, root, holds)));
    bare.forEach((el) => {
      let into;
      if (loose.has(el)) {
        into = el.ownerDocument.createDocumentFragment();
      } else {
        into = el.ownerDocument.createElement("p");
        Array.from(el.attributes).forEach((a) => into.setAttribute(a.name, a.value));
      }
      while (el.firstChild) into.appendChild(el.firstChild);
      el.replaceWith(into);
    });
  }
  var exportDocument = null;
  function inertDocument() {
    return exportDocument || (exportDocument = document.implementation.createHTMLDocument(""));
  }
  function buildSerializer(schema2, rawChunks) {
    const nodes2 = DOMSerializer.nodesFromSchema(schema2);
    const placeholder = (html) => {
      const el = inertDocument().createElement("dw-raw-placeholder");
      el.setAttribute("data-key", String(rawChunks.push(html) - 1));
      return el;
    };
    nodes2.html_mixed = (node) => {
      const dom = inertDocument().createElement(node.attrs.tag == "center" ? "center" : "div");
      const extra = wrapperAttrs(node.attrs.extra);
      Object.keys(extra).forEach((name) => dom.setAttribute(name, extra[name]));
      dom.dwMixed = true;
      return { dom, contentDOM: dom };
    };
    nodes2.html_block = (node) => placeholder(node.textContent);
    nodes2.html_inline = (node) => {
      const el = placeholder(node.attrs.html);
      el.dwInline = node.attrs.html;
      return el;
    };
    return new DOMSerializer(nodes2, DOMSerializer.marksFromSchema(schema2));
  }
  function flattenNewlines(html) {
    return html.split(/(<(pre|textarea|script|style)\b[\s\S]*?<\/\2\s*>)/i).map((part, i2) => i2 % 3 == 0 ? part.replace(/\s*\r?\n\s*/g, " ") : i2 % 3 == 1 ? part : "").join("");
  }
  function markCutJoins(root) {
    const mark = (kind, n) => "" + kind + n + "";
    const plainP = (el) => isParagraph(el) && !el.attributes.length;
    const joins = [];
    root.querySelectorAll("cut").forEach((cut, n) => {
      const lead = cut.hasAttribute("data-dw-lead");
      const tail = cut.hasAttribute("data-dw-tail");
      const leadSpace = cut.getAttribute("data-dw-lead") == "space";
      const tailSpace = cut.getAttribute("data-dw-tail") == "space";
      cut.removeAttribute("data-dw-lead");
      cut.removeAttribute("data-dw-tail");
      const before = cut.previousElementSibling;
      const after = cut.nextElementSibling;
      const first = cut.firstElementChild;
      const last = cut.lastElementChild;
      const joinLead = lead && isParagraph(before);
      const outer = lead ? before : last;
      const sameAs = (a, b) => isParagraph(a) && isParagraph(b) && a.attributes.length == b.attributes.length && Array.from(a.attributes).every((at) => b.getAttribute(at.name) === at.value);
      const joinTail = tail && isParagraph(last) && (plainP(after) || sameAs(after, outer));
      if (!joinLead && !joinTail) return;
      cut.prepend(document.createTextNode(mark("C", n)));
      if (joinLead) {
        before.append(document.createTextNode((leadSpace ? " " : "") + mark("L", n)));
        if (plainP(first)) first.prepend(document.createTextNode(mark("F", n)));
      } else if (first == last && plainP(first)) {
        first.prepend(document.createTextNode(mark("S", n)));
      }
      if (joinTail) {
        last.append(document.createTextNode(mark("E", n)));
        after.prepend(document.createTextNode(mark("T", n) + (tailSpace ? " " : "")));
      } else if (joinLead && first == last && plainP(first)) {
        first.append(document.createTextNode(mark("Z", n)));
      }
      joins.push(n);
    });
    return (html) => {
      joins.forEach((n) => {
        const m = (kind) => mark(kind, n);
        const cutOpen = '(<cut\\b(?:[^>"]|"[^"]*")*>)' + m("C");
        html = html.replace(new RegExp(m("L") + "</p>\\s*" + cutOpen + "<p>" + m("F")), "$1").replace(new RegExp(m("L") + "</p>\\s*" + cutOpen), "$1</p>").replace(new RegExp(cutOpen + "<p>" + m("S")), "<p>$1").replace(new RegExp(m("E") + "</p>(</cut>)\\s*<p\\b[^>]*>" + m("T")), "$1").replace(new RegExp(m("Z") + "</p></cut>"), "</cut></p>");
      });
      return html.replace(/\u0002[A-Z]\d+\u0002/g, "");
    };
  }
  function casualParagraphs(root, inlineRaw) {
    const plain = (el) => isParagraph(el) && !el.attributes.length && el.textContent.indexOf("") < 0;
    const rawLine = (el) => el.nodeType == 1 && el.localName == "dw-raw-placeholder" && inlineRaw(el.getAttribute("data-key"));
    let lastWasText = false;
    let blanks = 0;
    Array.from(root.childNodes).forEach((node) => {
      const para = plain(node);
      if (!para && !rawLine(node)) {
        lastWasText = false;
        blanks = 0;
        return;
      }
      if (para && !hasContent(node)) {
        node.remove();
        blanks++;
        return;
      }
      if (para)
        node.querySelectorAll("br").forEach((br) => {
          if (!br.closest("pre")) br.replaceWith(document.createTextNode(""));
        });
      const sep = (lastWasText ? "" : "") + "".repeat(blanks);
      if (sep) node.before(document.createTextNode(sep));
      if (para) node.replaceWith(...node.childNodes);
      lastWasText = true;
      blanks = 0;
    });
  }
  function blockLevelHTML(html) {
    return /^\s*<(?:table|div|p|ul|ol|dl|blockquote|pre|h[1-6]|hr|form|center|iframe|object|embed|video|audio|details|fieldset|cut|lj-cut|poll|lj-poll|(?:lj-)?poll-\d+|site-embed|lj-embed|lj-raw|raw-code|style|script)\b/i.test(html || "");
  }
  function blankParagraphs(root) {
    root.querySelectorAll("p").forEach((p) => {
      if (!p.childNodes.length) p.appendChild(document.createElement("br"));
    });
  }
  function exportHTML(schema2, doc3, opts) {
    opts = opts || {};
    const children = [];
    doc3.content.forEach((child) => children.push(child));
    while (children.length > 1 && children[children.length - 1].type.name == "paragraph" && !children[children.length - 1].attrs.extra && children[children.length - 1].content.size == 0)
      children.pop();
    if (children.length == 1 && children[0].type.name == "paragraph" && !children[0].attrs.extra && children[0].content.size == 0)
      return "";
    const rawChunks = [];
    const serializer = buildSerializer(schema2, rawChunks);
    const out = inertDocument();
    const div = out.createElement("div");
    const wasRaw = render.raw;
    render.raw = true;
    try {
      children.forEach((child, i2) => {
        if (i2 && !opts.flatten) div.appendChild(out.createTextNode("\n\n"));
        div.appendChild(serializer.serializeNode(child, { document: out }));
      });
    } finally {
      render.raw = wasRaw;
    }
    unwrapBare(div);
    unwrapTightListItems(div);
    unwrapTightCells(div);
    unwrapTightDetails(div);
    const joinCuts = markCutJoins(div);
    if (opts.flatten) casualParagraphs(div, (key2) => !blockLevelHTML(rawChunks[+key2]));
    else blankParagraphs(div);
    div.querySelectorAll("dw-raw-placeholder").forEach((ph) => {
      ph.replaceWith(
        document.createTextNode("DWRAW" + ph.getAttribute("data-key") + "")
      );
    });
    let markup = div.innerHTML.replace(/<\/user>/g, "");
    if (opts.flatten)
      markup = markup.replace(/<((?:ul|ol)\b[^>]*)>(?=<li[\s>])/g, "<$1>").replace(/<\/li>(?=<(?:li[\s>]|\/ul>|\/ol>))/g, "</li>");
    const html = joinCuts(markup).replace(
      /\u0001DWRAW(\d+)\u0001/g,
      (m, key2) => rawChunks[+key2]
    );
    return opts.flatten ? flattenNewlines(html).replace(/\u0003/g, "\n") : html;
  }
  function rawBlockFromText(text) {
    const trimmed = String(text || "").trim();
    const m = /^<(poll|lj-poll|site-embed|lj-embed|iframe|object|embed)\b/i.exec(trimmed);
    if (!m) return null;
    if (m[1].toLowerCase() == "embed") return /^<embed\b[^<]*>$/i.test(trimmed) ? trimmed : null;
    const closer = new RegExp("</" + m[1] + "\\s*>$|/>$", "i");
    return closer.test(trimmed) ? trimmed : null;
  }

  // src/nodeviews.js
  var CutView = class {
    constructor(node, view, getPos, strings) {
      this.dom = document.createElement("div");
      this.dom.className = "dw-editor-cut";
      this.header = document.createElement("div");
      this.header.className = "dw-editor-cut-header";
      this.header.contentEditable = "false";
      const icon2 = document.createElement("span");
      icon2.className = "dw-editor-cut-icon";
      icon2.setAttribute("aria-hidden", "true");
      icon2.textContent = "\u2702";
      this.input = document.createElement("input");
      this.input.type = "text";
      this.input.className = "dw-editor-cut-text";
      this.input.placeholder = strings.cutDefault;
      this.input.setAttribute("aria-label", strings.cutCaption);
      this.input.value = node.attrs.text || "";
      this.input.addEventListener("input", () => {
        const pos = getPos();
        if (pos == null) return;
        view.dispatch(
          view.state.tr.setNodeMarkup(pos, null, { text: this.input.value })
        );
      });
      this.input.addEventListener("keydown", (e) => {
        if (e.key != "Enter" && e.key != "ArrowDown") return;
        e.preventDefault();
        const pos = getPos();
        if (pos == null) return;
        const $inside = view.state.doc.resolve(pos + 1);
        view.dispatch(view.state.tr.setSelection(Selection.near($inside)));
        view.focus();
      });
      this.header.appendChild(icon2);
      this.header.appendChild(this.input);
      this.dom.appendChild(this.header);
      this.contentDOM = document.createElement("div");
      this.contentDOM.className = "dw-editor-cut-content";
      this.dom.appendChild(this.contentDOM);
      this.setJoins(node);
    }
    // A cut joined to the paragraph above has its link text at the end of
    // that paragraph instead of in its own header (see cutChips).
    setJoins(node) {
      this.dom.classList.toggle("dw-editor-cut-lead", !!node.attrs.lead);
      this.dom.classList.toggle("dw-editor-cut-tail", !!node.attrs.tail);
    }
    update(node) {
      if (node.type.name != "cut") return false;
      this.setJoins(node);
      const text = node.attrs.text || "";
      if (this.input.value != text) this.input.value = text;
      return true;
    }
    stopEvent(event) {
      return this.header.contains(event.target);
    }
    ignoreMutation(mutation) {
      return !this.contentDOM.contains(mutation.target);
    }
  };
  function pickIcon(icons, attrs) {
    if (!icons) return null;
    if (attrs.site)
      return icons.sites && icons.sites[attrs.site.toLowerCase()] || icons.fallback || null;
    return icons.local && (icons.local[attrs.ctype] || icons.local.P) || null;
  }
  var UserView = class {
    constructor(node, icons) {
      this.dom = document.createElement("span");
      this.dom.className = "dw-editor-user" + (node.attrs.site ? " dw-editor-user-external" : "");
      const icon2 = pickIcon(icons, node.attrs);
      if (icon2) {
        const img = document.createElement("img");
        img.className = "dw-editor-user-icon";
        img.src = icon2.url;
        if (icon2.width) img.width = icon2.width;
        if (icon2.height) img.height = icon2.height;
        img.alt = "";
        this.dom.appendChild(img);
      }
      const label = document.createElement("span");
      label.textContent = node.attrs.name;
      this.dom.appendChild(label);
      this.dom.title = node.attrs.site ? node.attrs.name + " @ " + node.attrs.site : node.attrs.name;
    }
  };
  var POLL_REF = /^<(?:lj-)?poll-(\d+)>$/;
  var POLL_MARKUP = /^<(?:lj-)?poll\b[\s\S]*<\/(?:lj-)?poll\s*>$/i;
  function pollSummary(source) {
    const html = String(source || "").trim();
    const ref = POLL_REF.exec(html);
    if (ref) return { id: ref[1] };
    if (!POLL_MARKUP.test(html)) return null;
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const poll = tpl.content.querySelector("poll, lj-poll");
    if (!poll) return null;
    const clean = (text) => text.replace(/\s+/g, " ").trim();
    const questions = Array.from(poll.querySelectorAll("poll-question, lj-pq")).map((q) => {
      let text = "";
      q.childNodes.forEach((child) => {
        const tag = child.nodeType == 1 ? child.localName : null;
        if (tag != "poll-item" && tag != "lj-pi") text += child.textContent;
      });
      return {
        text: clean(text),
        type: (q.getAttribute("type") || "").toLowerCase(),
        items: Array.from(q.querySelectorAll("poll-item, lj-pi")).map(
          (i2) => clean(i2.textContent)
        )
      };
    });
    return { name: clean(poll.getAttribute("name") || ""), questions };
  }
  var ITEM_MARKERS = { radio: "\u25CB", check: "\u2610" };
  function convertHtmlBlock(view, pos) {
    const node = view.state.doc.nodeAt(pos);
    const content = importHTML(view.state.schema, node.textContent, { convert: true }).content;
    if (content.childCount == 1 && content.firstChild.type == node.type) return false;
    const tr = view.state.tr.replaceWith(pos, pos + node.nodeSize, content);
    view.dispatch(closeHistory(tr).scrollIntoView());
    return true;
  }
  var HtmlBlockView = class {
    constructor(node, view, getPos, strings, previews, decorations) {
      this.strings = strings;
      this.previews = previews;
      this.dom = document.createElement("div");
      this.dom.className = "dw-editor-html-block";
      this.badge = document.createElement("div");
      this.badge.className = "dw-editor-html-badge";
      this.badge.contentEditable = "false";
      this.label = document.createElement("span");
      this.badge.appendChild(this.label);
      this.editButton = document.createElement("button");
      this.editButton.type = "button";
      this.editButton.className = "dw-editor-html-edit";
      this.editButton.textContent = strings.pollEditHTML;
      const editSource = (e) => {
        e.preventDefault();
        const pos = getPos();
        if (pos == null) return;
        const end = pos + view.state.doc.nodeAt(pos).nodeSize - 1;
        const tr = view.state.tr.setSelection(TextSelection.create(view.state.doc, end));
        view.dispatch(tr.setMeta(activeKey, true));
        view.focus();
      };
      this.editButton.addEventListener("click", editSource);
      this.convertButton = document.createElement("button");
      this.convertButton.type = "button";
      this.convertButton.className = "dw-editor-html-convert";
      this.convertButton.textContent = strings.htmlBlockConvert;
      this.convertButton.addEventListener("click", (e) => {
        e.preventDefault();
        const pos = getPos();
        if (pos == null || !window.confirm(strings.htmlBlockConvertConfirm)) return;
        if (!convertHtmlBlock(view, pos)) window.alert(strings.htmlBlockConvertNone);
        view.focus();
      });
      this.badge.appendChild(this.convertButton);
      this.badge.appendChild(this.editButton);
      this.dom.appendChild(this.badge);
      this.preview = document.createElement("div");
      this.preview.className = "dw-editor-poll-preview";
      this.preview.contentEditable = "false";
      this.preview.addEventListener("click", (e) => {
        if (!e.target.closest("a")) editSource(e);
      });
      this.dom.appendChild(this.preview);
      this.contentDOM = document.createElement("pre");
      this.contentDOM.className = "dw-editor-html-source";
      this.contentDOM.setAttribute("data-placeholder", strings.htmlBlockPlaceholder);
      this.dom.appendChild(this.contentDOM);
      this.render(node, decorations);
    }
    render(node, decorations) {
      const source = node.textContent;
      const active = (decorations || []).some((d) => d.spec.htmlActive);
      if (source === this.source || active && this.source !== void 0) {
        this.dom.classList.toggle("dw-editor-html-empty", source == "");
        return;
      }
      this.dom.classList.toggle("dw-editor-html-empty", source == "");
      this.source = source;
      const poll = pollSummary(source);
      const picture = !poll && this.previews ? previewHTML(source) : null;
      this.dom.classList.toggle("dw-editor-html-poll", !!poll);
      this.dom.classList.toggle("dw-editor-html-preview", !!(poll || picture));
      this.dom.classList.toggle("dw-editor-html-convertible", !!picture);
      this.label.textContent = poll ? this.strings.pollLabel : this.strings.htmlBlockLabel;
      this.preview.textContent = "";
      if (poll) this.renderPoll(poll);
      else if (picture) this.preview.appendChild(picture);
    }
    renderPoll(poll) {
      const add = (parent, tag, className, text) => {
        const el = document.createElement(tag);
        el.className = className;
        if (text != null) el.textContent = text;
        parent.appendChild(el);
        return el;
      };
      if (poll.id) {
        add(this.preview, "div", "dw-editor-poll-name", this.strings.pollPosted.replace("[[id]]", poll.id));
        const link = add(this.preview, "a", "dw-editor-poll-link", this.strings.pollView);
        link.href = "/poll/?id=" + poll.id;
        link.target = "_blank";
        link.rel = "noopener";
        return;
      }
      if (poll.name) add(this.preview, "div", "dw-editor-poll-name", poll.name);
      poll.questions.forEach((q) => {
        add(this.preview, "div", "dw-editor-poll-question", q.text);
        if (!q.items.length) return;
        const list = add(this.preview, "ul", "dw-editor-poll-items");
        q.items.forEach((item) => {
          const li = add(list, "li", "", item);
          li.setAttribute("data-marker", ITEM_MARKERS[q.type] || "\u2022");
        });
      });
    }
    update(node, decorations) {
      if (node.type.name != "html_block") return false;
      this.render(node, decorations);
      return true;
    }
    stopEvent(event) {
      return this.badge.contains(event.target) || this.preview.contains(event.target);
    }
    ignoreMutation(mutation) {
      return !this.contentDOM.contains(mutation.target);
    }
  };
  var activeKey = new PluginKey("dwActiveHtmlBlock");
  function activeHtmlBlock() {
    return new Plugin({
      key: activeKey,
      state: {
        init: () => false,
        apply: (tr, used) => used || !!(tr.getMeta(activeKey) || tr.getMeta("pointer"))
      },
      props: {
        // Ahead of the keymaps, which would act on a block still hidden.
        handleDOMEvents: {
          keydown(view) {
            if (!activeKey.getState(view.state))
              view.dispatch(view.state.tr.setMeta(activeKey, true));
            return false;
          }
        },
        decorations(state) {
          if (!activeKey.getState(state)) return null;
          const { $head } = state.selection;
          for (let d = $head.depth; d > 0; d--) {
            if ($head.node(d).type.name != "html_block") continue;
            const pos = $head.before(d);
            return DecorationSet.create(state.doc, [
              Decoration.node(
                pos,
                pos + $head.node(d).nodeSize,
                { class: "dw-editor-html-active" },
                { htmlActive: true }
              )
            ]);
          }
          return null;
        }
      }
    });
  }
  var HtmlInlineView = class {
    constructor(node) {
      this.dom = document.createElement("span");
      this.dom.className = "dw-editor-html-inline";
      this.dom.contentEditable = "false";
      this.render(node);
    }
    render(node) {
      const html = node.attrs.html;
      const open = /^<[^>]*>/.exec(html);
      this.dom.textContent = open ? open[0] : html.slice(0, 40);
      this.dom.title = html;
    }
    update(node) {
      if (node.type.name != "html_inline") return false;
      this.render(node);
      return true;
    }
  };
  var ImageLinkView = class {
    constructor(node, strings) {
      this.strings = strings;
      this.dom = document.createElement("span");
      this.dom.className = "dw-editor-image-link";
      this.dom.contentEditable = "false";
      this.render(node);
    }
    render(node) {
      const src = node.attrs.src;
      this.dom.textContent = safeForView(src) ? src : this.strings.image;
      this.dom.title = node.attrs.alt || "";
    }
    update(node) {
      if (node.type.name != "image") return false;
      this.render(node);
      return true;
    }
  };
  var CSS_LOADS = /url\(|image-set\(|var\(/i;
  function stopLoads(el) {
    el.removeAttribute("background");
    if (!el.hasAttribute("style")) return;
    Array.from(el.style).forEach((prop) => {
      if (CSS_LOADS.test(el.style.getPropertyValue(prop))) el.style.removeProperty(prop);
    });
    if (CSS_LOADS.test(el.style.cssText)) el.removeAttribute("style");
  }
  function drawWithoutLoads(item, inline) {
    const drawn = DOMSerializer.renderSpec(
      document,
      item.type.spec.toDOM(item, inline),
      null,
      item.attrs
    );
    [drawn.dom, ...drawn.dom.querySelectorAll("*")].forEach(stopLoads);
    return drawn;
  }
  function detailsView(className, node) {
    const dom = document.createElement("div");
    dom.className = className;
    const style = parseStyle(node.attrs.extra && node.attrs.extra.style) || [];
    dom.style.textAlign = getStyleProp(style, "text-align") || "";
    dom.style.marginLeft = getStyleProp(style, "margin-left") || "";
    return { dom, contentDOM: dom };
  }
  function buildViews(options) {
    const strings = options.strings;
    const icons = options.icons;
    const nodeViews = {
      cut: (node, view, getPos) => new CutView(node, view, getPos, strings),
      user: (node) => new UserView(node, icons),
      html_block: (node, view, getPos, decorations) => new HtmlBlockView(
        node,
        view,
        getPos,
        strings,
        options.profile == "entry",
        decorations
      ),
      html_inline: (node) => new HtmlInlineView(node),
      details: (node) => detailsView("dw-editor-details", node),
      details_summary: (node) => detailsView("dw-editor-details-summary", node)
    };
    const markViews = {};
    if (options.profile == "anon") {
      nodeViews.image = (node) => new ImageLinkView(node, strings);
      Object.values(schema.nodes).forEach((type) => {
        if (type.spec.toDOM && !nodeViews[type.name])
          nodeViews[type.name] = (node) => drawWithoutLoads(node);
      });
      Object.values(schema.marks).forEach((type) => {
        markViews[type.name] = (mark, view, inline) => drawWithoutLoads(mark, inline);
      });
    }
    return { nodeViews, markViews };
  }
  function cutChip(view, getPos, strings) {
    const chip = document.createElement("span");
    chip.className = "dw-editor-cut-chip";
    chip.contentEditable = "false";
    const icon2 = document.createElement("span");
    icon2.className = "dw-editor-cut-icon";
    icon2.setAttribute("aria-hidden", "true");
    icon2.textContent = "\u2702";
    const input = document.createElement("input");
    input.type = "text";
    input.className = "dw-editor-cut-text";
    input.placeholder = strings.cutDefault;
    input.setAttribute("aria-label", strings.cutCaption);
    chip.appendChild(icon2);
    chip.appendChild(input);
    const cutPos = () => {
      const pos = getPos();
      if (pos == null) return null;
      const node = view.state.doc.nodeAt(pos + 1);
      return node && node.type.name == "cut" ? pos + 1 : null;
    };
    const fit = () => {
      input.size = Math.max(4, (input.value || input.placeholder).length + 1);
    };
    chip.dwSync = () => {
      const pos = cutPos();
      if (pos == null || document.activeElement == input) return;
      const text = view.state.doc.nodeAt(pos).attrs.text || "";
      if (input.value != text) input.value = text;
      fit();
    };
    input.addEventListener("input", () => {
      fit();
      const pos = cutPos();
      if (pos == null) return;
      const node = view.state.doc.nodeAt(pos);
      view.dispatch(
        view.state.tr.setNodeMarkup(pos, null, Object.assign({}, node.attrs, { text: input.value }))
      );
    });
    input.addEventListener("keydown", (e) => {
      if (e.key != "Enter" && e.key != "ArrowDown") return;
      e.preventDefault();
      const pos = cutPos();
      if (pos == null) return;
      view.dispatch(view.state.tr.setSelection(Selection.near(view.state.doc.resolve(pos + 1))));
      view.focus();
    });
    chip.dwSync();
    return chip;
  }
  function cutChips(strings) {
    const key2 = new PluginKey("cutChips");
    return new Plugin({
      key: key2,
      props: {
        decorations(state) {
          const decos = [];
          let n = 0;
          state.doc.descendants((node, pos, parent, index) => {
            if (node.type.name != "cut") return true;
            if (node.attrs.lead && index > 0) {
              const before = parent.child(index - 1);
              const start = pos - before.nodeSize;
              decos.push(
                Decoration.node(start, pos, { class: "dw-editor-cut-lead-para" }),
                Decoration.widget(pos - 1, (view, getPos) => cutChip(view, getPos, strings), {
                  side: 1,
                  key: "cut-chip-" + n++,
                  ignoreSelection: true,
                  stopEvent: () => true
                })
              );
            }
            if (node.attrs.tail && index + 1 < parent.childCount) {
              const after = parent.child(index + 1);
              const start = pos + node.nodeSize;
              decos.push(
                Decoration.node(start, start + after.nodeSize, {
                  class: "dw-editor-cut-tail-para"
                })
              );
            }
            return true;
          });
          return decos.length ? DecorationSet.create(state.doc, decos) : null;
        }
      },
      // A chip is kept while its cut is, so bring its text up to date when
      // it changes some other way (undo).
      view: () => ({
        update(view) {
          view.dom.querySelectorAll(".dw-editor-cut-chip").forEach((chip) => {
            if (chip.dwSync) chip.dwSync();
          });
        }
      })
    });
  }

  // node_modules/prosemirror-commands/dist/index.js
  var deleteSelection = (state, dispatch) => {
    if (state.selection.empty)
      return false;
    if (dispatch)
      dispatch(state.tr.deleteSelection().scrollIntoView());
    return true;
  };
  function atBlockStart(state, view) {
    let { $cursor } = state.selection;
    if (!$cursor || (view ? !view.endOfTextblock("backward", state) : $cursor.parentOffset > 0))
      return null;
    return $cursor;
  }
  var joinBackward = (state, dispatch, view) => {
    let $cursor = atBlockStart(state, view);
    if (!$cursor)
      return false;
    let $cut = findCutBefore($cursor);
    if (!$cut) {
      let range = $cursor.blockRange(), target = range && liftTarget(range);
      if (target == null)
        return false;
      if (dispatch)
        dispatch(state.tr.lift(range, target).scrollIntoView());
      return true;
    }
    let before = $cut.nodeBefore;
    if (deleteBarrier(state, $cut, dispatch, -1))
      return true;
    if ($cursor.parent.content.size == 0 && (textblockAt(before, "end") || NodeSelection.isSelectable(before))) {
      for (let depth = $cursor.depth; ; depth--) {
        let delStep = replaceStep(state.doc, $cursor.before(depth), $cursor.after(depth), Slice.empty);
        if (delStep && delStep.slice.size < delStep.to - delStep.from) {
          if (dispatch) {
            let tr = state.tr.step(delStep);
            tr.setSelection(textblockAt(before, "end") ? Selection.findFrom(tr.doc.resolve(tr.mapping.map($cut.pos, -1)), -1) : NodeSelection.create(tr.doc, $cut.pos - before.nodeSize));
            dispatch(tr.scrollIntoView());
          }
          return true;
        }
        if (depth == 1 || $cursor.node(depth - 1).childCount > 1)
          break;
      }
    }
    if (before.isAtom && $cut.depth == $cursor.depth - 1) {
      if (dispatch)
        dispatch(state.tr.delete($cut.pos - before.nodeSize, $cut.pos).scrollIntoView());
      return true;
    }
    return false;
  };
  function textblockAt(node, side, only = false) {
    for (let scan = node; scan; scan = side == "start" ? scan.firstChild : scan.lastChild) {
      if (scan.isTextblock)
        return true;
      if (only && scan.childCount != 1)
        return false;
    }
    return false;
  }
  var selectNodeBackward = (state, dispatch, view) => {
    let { $head, empty: empty2 } = state.selection, $cut = $head;
    if (!empty2)
      return false;
    if ($head.parent.isTextblock) {
      if (view ? !view.endOfTextblock("backward", state) : $head.parentOffset > 0)
        return false;
      $cut = findCutBefore($head);
    }
    let node = $cut && $cut.nodeBefore;
    if (!node || !NodeSelection.isSelectable(node))
      return false;
    if (dispatch)
      dispatch(state.tr.setSelection(NodeSelection.create(state.doc, $cut.pos - node.nodeSize)).scrollIntoView());
    return true;
  };
  function findCutBefore($pos) {
    if (!$pos.parent.type.spec.isolating)
      for (let i2 = $pos.depth - 1; i2 >= 0; i2--) {
        if ($pos.index(i2) > 0)
          return $pos.doc.resolve($pos.before(i2 + 1));
        if ($pos.node(i2).type.spec.isolating)
          break;
      }
    return null;
  }
  function atBlockEnd(state, view) {
    let { $cursor } = state.selection;
    if (!$cursor || (view ? !view.endOfTextblock("forward", state) : $cursor.parentOffset < $cursor.parent.content.size))
      return null;
    return $cursor;
  }
  var joinForward = (state, dispatch, view) => {
    let $cursor = atBlockEnd(state, view);
    if (!$cursor)
      return false;
    let $cut = findCutAfter($cursor);
    if (!$cut)
      return false;
    let after = $cut.nodeAfter;
    if (deleteBarrier(state, $cut, dispatch, 1))
      return true;
    if ($cursor.parent.content.size == 0 && (textblockAt(after, "start") || NodeSelection.isSelectable(after))) {
      let delStep = replaceStep(state.doc, $cursor.before(), $cursor.after(), Slice.empty);
      if (delStep && delStep.slice.size < delStep.to - delStep.from) {
        if (dispatch) {
          let tr = state.tr.step(delStep);
          tr.setSelection(textblockAt(after, "start") ? Selection.findFrom(tr.doc.resolve(tr.mapping.map($cut.pos)), 1) : NodeSelection.create(tr.doc, tr.mapping.map($cut.pos)));
          dispatch(tr.scrollIntoView());
        }
        return true;
      }
    }
    if (after.isAtom && $cut.depth == $cursor.depth - 1) {
      if (dispatch)
        dispatch(state.tr.delete($cut.pos, $cut.pos + after.nodeSize).scrollIntoView());
      return true;
    }
    return false;
  };
  var selectNodeForward = (state, dispatch, view) => {
    let { $head, empty: empty2 } = state.selection, $cut = $head;
    if (!empty2)
      return false;
    if ($head.parent.isTextblock) {
      if (view ? !view.endOfTextblock("forward", state) : $head.parentOffset < $head.parent.content.size)
        return false;
      $cut = findCutAfter($head);
    }
    let node = $cut && $cut.nodeAfter;
    if (!node || !NodeSelection.isSelectable(node))
      return false;
    if (dispatch)
      dispatch(state.tr.setSelection(NodeSelection.create(state.doc, $cut.pos)).scrollIntoView());
    return true;
  };
  function findCutAfter($pos) {
    if (!$pos.parent.type.spec.isolating)
      for (let i2 = $pos.depth - 1; i2 >= 0; i2--) {
        let parent = $pos.node(i2);
        if ($pos.index(i2) + 1 < parent.childCount)
          return $pos.doc.resolve($pos.after(i2 + 1));
        if (parent.type.spec.isolating)
          break;
      }
    return null;
  }
  var lift2 = (state, dispatch) => {
    let { $from, $to } = state.selection;
    let range = $from.blockRange($to), target = range && liftTarget(range);
    if (target == null)
      return false;
    if (dispatch)
      dispatch(state.tr.lift(range, target).scrollIntoView());
    return true;
  };
  var newlineInCode = (state, dispatch) => {
    let { $head, $anchor } = state.selection;
    if (!$head.parent.type.spec.code || !$head.sameParent($anchor))
      return false;
    if (dispatch)
      dispatch(state.tr.insertText("\n").scrollIntoView());
    return true;
  };
  function defaultBlockAt(match) {
    for (let i2 = 0; i2 < match.edgeCount; i2++) {
      let { type } = match.edge(i2);
      if (type.isTextblock && !type.hasRequiredAttrs())
        return type;
    }
    return null;
  }
  var exitCode = (state, dispatch) => {
    let { $head, $anchor } = state.selection;
    if (!$head.parent.type.spec.code || !$head.sameParent($anchor))
      return false;
    let above = $head.node(-1), after = $head.indexAfter(-1), type = defaultBlockAt(above.contentMatchAt(after));
    if (!type || !above.canReplaceWith(after, after, type))
      return false;
    if (dispatch) {
      let pos = $head.after(), tr = state.tr.replaceWith(pos, pos, type.createAndFill());
      tr.setSelection(Selection.near(tr.doc.resolve(pos), 1));
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
  var createParagraphNear = (state, dispatch) => {
    let sel = state.selection, { $from, $to } = sel;
    if (sel instanceof AllSelection || $from.parent.inlineContent || $to.parent.inlineContent)
      return false;
    let type = defaultBlockAt($to.parent.contentMatchAt($to.indexAfter()));
    if (!type || !type.isTextblock)
      return false;
    if (dispatch) {
      let side = (!$from.parentOffset && $to.index() < $to.parent.childCount ? $from : $to).pos;
      let tr = state.tr.insert(side, type.createAndFill());
      tr.setSelection(TextSelection.create(tr.doc, side + 1));
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
  var liftEmptyBlock = (state, dispatch) => {
    let { $cursor } = state.selection;
    if (!$cursor || $cursor.parent.content.size)
      return false;
    if ($cursor.depth > 1 && $cursor.after() != $cursor.end(-1)) {
      let before = $cursor.before();
      if (canSplit(state.doc, before)) {
        if (dispatch)
          dispatch(state.tr.split(before).scrollIntoView());
        return true;
      }
    }
    let range = $cursor.blockRange(), target = range && liftTarget(range);
    if (target == null)
      return false;
    if (dispatch)
      dispatch(state.tr.lift(range, target).scrollIntoView());
    return true;
  };
  function splitBlockAs(splitNode) {
    return (state, dispatch) => {
      let { $from, $to } = state.selection;
      if (state.selection instanceof NodeSelection && state.selection.node.isBlock) {
        if (!$from.parentOffset || !canSplit(state.doc, $from.pos))
          return false;
        if (dispatch)
          dispatch(state.tr.split($from.pos).scrollIntoView());
        return true;
      }
      if (!$from.depth)
        return false;
      let types = [];
      let splitDepth, deflt, atEnd = false, atStart = false;
      for (let d = $from.depth; ; d--) {
        let node = $from.node(d);
        if (node.isBlock) {
          atEnd = $from.end(d) == $from.pos + ($from.depth - d);
          atStart = $from.start(d) == $from.pos - ($from.depth - d);
          deflt = defaultBlockAt($from.node(d - 1).contentMatchAt($from.indexAfter(d - 1)));
          let splitType = splitNode && splitNode($to.parent, atEnd, $from);
          types.unshift(splitType || (atEnd && deflt ? { type: deflt } : null));
          splitDepth = d;
          break;
        } else {
          if (d == 1)
            return false;
          types.unshift(null);
        }
      }
      let tr = state.tr;
      if (state.selection instanceof TextSelection || state.selection instanceof AllSelection)
        tr.deleteSelection();
      let splitPos = tr.mapping.map($from.pos);
      let can = canSplit(tr.doc, splitPos, types.length, types);
      if (!can) {
        types[0] = deflt ? { type: deflt } : null;
        can = canSplit(tr.doc, splitPos, types.length, types);
      }
      if (!can)
        return false;
      tr.split(splitPos, types.length, types);
      if (!atEnd && atStart && $from.node(splitDepth).type != deflt) {
        let first = tr.mapping.map($from.before(splitDepth)), $first = tr.doc.resolve(first);
        if (deflt && $from.node(splitDepth - 1).canReplaceWith($first.index(), $first.index() + 1, deflt))
          tr.setNodeMarkup(tr.mapping.map($from.before(splitDepth)), deflt);
      }
      if (dispatch)
        dispatch(tr.scrollIntoView());
      return true;
    };
  }
  var splitBlock = splitBlockAs();
  var selectAll = (state, dispatch) => {
    if (dispatch)
      dispatch(state.tr.setSelection(new AllSelection(state.doc)));
    return true;
  };
  function joinMaybeClear(state, $pos, dispatch) {
    let before = $pos.nodeBefore, after = $pos.nodeAfter, index = $pos.index();
    if (!before || !after || !before.type.compatibleContent(after.type))
      return false;
    if (!before.content.size && $pos.parent.canReplace(index - 1, index)) {
      if (dispatch)
        dispatch(state.tr.delete($pos.pos - before.nodeSize, $pos.pos).scrollIntoView());
      return true;
    }
    if (!$pos.parent.canReplace(index, index + 1) || !(after.isTextblock || canJoin(state.doc, $pos.pos)))
      return false;
    if (dispatch)
      dispatch(state.tr.join($pos.pos).scrollIntoView());
    return true;
  }
  function deleteBarrier(state, $cut, dispatch, dir) {
    let before = $cut.nodeBefore, after = $cut.nodeAfter, conn, match;
    let isolated = before.type.spec.isolating || after.type.spec.isolating;
    if (!isolated && joinMaybeClear(state, $cut, dispatch))
      return true;
    let canDelAfter = !isolated && $cut.parent.canReplace($cut.index(), $cut.index() + 1);
    if (canDelAfter && (conn = (match = before.contentMatchAt(before.childCount)).findWrapping(after.type)) && match.matchType(conn[0] || after.type).validEnd) {
      if (dispatch) {
        let end = $cut.pos + after.nodeSize, wrap2 = Fragment.empty;
        for (let i2 = conn.length - 1; i2 >= 0; i2--)
          wrap2 = Fragment.from(conn[i2].create(null, wrap2));
        wrap2 = Fragment.from(before.copy(wrap2));
        let tr = state.tr.step(new ReplaceAroundStep($cut.pos - 1, end, $cut.pos, end, new Slice(wrap2, 1, 0), conn.length, true));
        let $joinAt = tr.doc.resolve(end + 2 * conn.length);
        if ($joinAt.nodeAfter && $joinAt.nodeAfter.type == before.type && canJoin(tr.doc, $joinAt.pos))
          tr.join($joinAt.pos);
        dispatch(tr.scrollIntoView());
      }
      return true;
    }
    let selAfter = after.type.spec.isolating || dir > 0 && isolated ? null : Selection.findFrom($cut, 1);
    let range = selAfter && selAfter.$from.blockRange(selAfter.$to), target = range && liftTarget(range);
    if (target != null && target >= $cut.depth) {
      if (dispatch)
        dispatch(state.tr.lift(range, target).scrollIntoView());
      return true;
    }
    if (canDelAfter && textblockAt(after, "start", true) && textblockAt(before, "end")) {
      let at = before, wrap2 = [];
      for (; ; ) {
        wrap2.push(at);
        if (at.isTextblock)
          break;
        at = at.lastChild;
      }
      let afterText = after, afterDepth = 1;
      for (; !afterText.isTextblock; afterText = afterText.firstChild)
        afterDepth++;
      if (at.canReplace(at.childCount, at.childCount, afterText.content)) {
        if (dispatch) {
          let end = Fragment.empty;
          for (let i2 = wrap2.length - 1; i2 >= 0; i2--)
            end = Fragment.from(wrap2[i2].copy(end));
          let tr = state.tr.step(new ReplaceAroundStep($cut.pos - wrap2.length, $cut.pos + after.nodeSize, $cut.pos + afterDepth, $cut.pos + after.nodeSize - afterDepth, new Slice(end, wrap2.length, 0), 0, true));
          dispatch(tr.scrollIntoView());
        }
        return true;
      }
    }
    return false;
  }
  function selectTextblockSide(side) {
    return function(state, dispatch) {
      let sel = state.selection, $pos = side < 0 ? sel.$from : sel.$to;
      let depth = $pos.depth;
      while ($pos.node(depth).isInline) {
        if (!depth)
          return false;
        depth--;
      }
      if (!$pos.node(depth).isTextblock)
        return false;
      if (dispatch)
        dispatch(state.tr.setSelection(TextSelection.create(state.doc, side < 0 ? $pos.start(depth) : $pos.end(depth))));
      return true;
    };
  }
  var selectTextblockStart = selectTextblockSide(-1);
  var selectTextblockEnd = selectTextblockSide(1);
  function wrapIn(nodeType, attrs = null) {
    return function(state, dispatch) {
      let { $from, $to } = state.selection;
      let range = $from.blockRange($to), wrapping = range && findWrapping(range, nodeType, attrs);
      if (!wrapping)
        return false;
      if (dispatch)
        dispatch(state.tr.wrap(range, wrapping).scrollIntoView());
      return true;
    };
  }
  function setBlockType2(nodeType, attrs = null) {
    return function(state, dispatch) {
      let applicable = false;
      for (let i2 = 0; i2 < state.selection.ranges.length && !applicable; i2++) {
        let { $from: { pos: from2 }, $to: { pos: to } } = state.selection.ranges[i2];
        state.doc.nodesBetween(from2, to, (node, pos) => {
          if (applicable)
            return false;
          if (!node.isTextblock || node.hasMarkup(nodeType, attrs))
            return;
          if (node.type == nodeType) {
            applicable = true;
          } else {
            let $pos = state.doc.resolve(pos), index = $pos.index();
            applicable = $pos.parent.canReplaceWith(index, index + 1, nodeType);
          }
        });
      }
      if (!applicable)
        return false;
      if (dispatch) {
        let tr = state.tr;
        for (let i2 = 0; i2 < state.selection.ranges.length; i2++) {
          let { $from: { pos: from2 }, $to: { pos: to } } = state.selection.ranges[i2];
          tr.setBlockType(from2, to, nodeType, attrs);
        }
        dispatch(tr.scrollIntoView());
      }
      return true;
    };
  }
  function markApplies(doc3, ranges, type, enterAtoms) {
    for (let i2 = 0; i2 < ranges.length; i2++) {
      let { $from, $to } = ranges[i2];
      let can = $from.depth == 0 ? doc3.inlineContent && doc3.type.allowsMarkType(type) : false;
      doc3.nodesBetween($from.pos, $to.pos, (node, pos) => {
        if (can || !enterAtoms && node.isAtom && node.isInline && pos >= $from.pos && pos + node.nodeSize <= $to.pos)
          return false;
        can = node.inlineContent && node.type.allowsMarkType(type);
      });
      if (can)
        return true;
    }
    return false;
  }
  function removeInlineAtoms(ranges) {
    let result = [];
    for (let i2 = 0; i2 < ranges.length; i2++) {
      let { $from, $to } = ranges[i2];
      $from.doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
        if (node.isAtom && node.content.size && node.isInline && pos >= $from.pos && pos + node.nodeSize <= $to.pos) {
          if (pos + 1 > $from.pos)
            result.push(new SelectionRange($from, $from.doc.resolve(pos + 1)));
          $from = $from.doc.resolve(pos + 1 + node.content.size);
          return false;
        }
      });
      if ($from.pos < $to.pos)
        result.push(new SelectionRange($from, $to));
    }
    return result;
  }
  function toggleMark(markType, attrs = null, options) {
    let removeWhenPresent = (options && options.removeWhenPresent) !== false;
    let enterAtoms = (options && options.enterInlineAtoms) !== false;
    let dropSpace = !(options && options.includeWhitespace);
    return function(state, dispatch) {
      let { empty: empty2, $cursor, ranges } = state.selection;
      if (empty2 && !$cursor || !markApplies(state.doc, ranges, markType, enterAtoms))
        return false;
      if (dispatch) {
        if ($cursor) {
          if (markType.isInSet(state.storedMarks || $cursor.marks()))
            dispatch(state.tr.removeStoredMark(markType));
          else
            dispatch(state.tr.addStoredMark(markType.create(attrs)));
        } else {
          let add, tr = state.tr;
          if (!enterAtoms)
            ranges = removeInlineAtoms(ranges);
          if (removeWhenPresent) {
            add = !ranges.some((r) => state.doc.rangeHasMark(r.$from.pos, r.$to.pos, markType));
          } else {
            add = !ranges.every((r) => {
              let missing = false;
              tr.doc.nodesBetween(r.$from.pos, r.$to.pos, (node, pos, parent) => {
                if (missing)
                  return false;
                missing = !markType.isInSet(node.marks) && !!parent && parent.type.allowsMarkType(markType) && !(node.isText && /^\s*$/.test(node.textBetween(Math.max(0, r.$from.pos - pos), Math.min(node.nodeSize, r.$to.pos - pos))));
              });
              return !missing;
            });
          }
          for (let i2 = 0; i2 < ranges.length; i2++) {
            let { $from, $to } = ranges[i2];
            if (!add) {
              tr.removeMark($from.pos, $to.pos, markType);
            } else {
              let from2 = $from.pos, to = $to.pos, start = $from.nodeAfter, end = $to.nodeBefore;
              let spaceStart = dropSpace && start && start.isText ? /^\s*/.exec(start.text)[0].length : 0;
              let spaceEnd = dropSpace && end && end.isText ? /\s*$/.exec(end.text)[0].length : 0;
              if (from2 + spaceStart < to) {
                from2 += spaceStart;
                to -= spaceEnd;
              }
              tr.addMark(from2, to, markType.create(attrs));
            }
          }
          dispatch(tr.scrollIntoView());
        }
      }
      return true;
    };
  }
  function chainCommands(...commands) {
    return function(state, dispatch, view) {
      for (let i2 = 0; i2 < commands.length; i2++)
        if (commands[i2](state, dispatch, view))
          return true;
      return false;
    };
  }
  var backspace = chainCommands(deleteSelection, joinBackward, selectNodeBackward);
  var del = chainCommands(deleteSelection, joinForward, selectNodeForward);
  var pcBaseKeymap = {
    "Enter": chainCommands(newlineInCode, createParagraphNear, liftEmptyBlock, splitBlock),
    "Mod-Enter": exitCode,
    "Backspace": backspace,
    "Mod-Backspace": backspace,
    "Shift-Backspace": backspace,
    "Delete": del,
    "Mod-Delete": del,
    "Mod-a": selectAll
  };
  var macBaseKeymap = {
    "Ctrl-h": pcBaseKeymap["Backspace"],
    "Alt-Backspace": pcBaseKeymap["Mod-Backspace"],
    "Ctrl-d": pcBaseKeymap["Delete"],
    "Ctrl-Alt-Backspace": pcBaseKeymap["Mod-Delete"],
    "Alt-Delete": pcBaseKeymap["Mod-Delete"],
    "Alt-d": pcBaseKeymap["Mod-Delete"],
    "Ctrl-a": selectTextblockStart,
    "Ctrl-e": selectTextblockEnd
  };
  for (let key2 in pcBaseKeymap)
    macBaseKeymap[key2] = pcBaseKeymap[key2];
  var mac4 = typeof navigator != "undefined" ? /Mac|iP(hone|[oa]d)/.test(navigator.platform) : typeof os != "undefined" && os.platform ? os.platform() == "darwin" : false;
  var baseKeymap = mac4 ? macBaseKeymap : pcBaseKeymap;

  // node_modules/prosemirror-schema-list/dist/index.js
  function wrapRangeInList(tr, range, listType, attrs = null) {
    let doJoin = false, outerRange = range, doc3 = range.$from.doc;
    if (range.depth >= 2 && range.$from.node(range.depth - 1).type.compatibleContent(listType) && range.startIndex == 0) {
      if (range.$from.index(range.depth - 1) == 0)
        return false;
      let $insert = doc3.resolve(range.start - 2);
      outerRange = new NodeRange($insert, $insert, range.depth);
      if (range.endIndex < range.parent.childCount)
        range = new NodeRange(range.$from, doc3.resolve(range.$to.end(range.depth)), range.depth);
      doJoin = true;
    }
    let wrap2 = findWrapping(outerRange, listType, attrs, range);
    if (!wrap2)
      return false;
    if (tr)
      doWrapInList(tr, range, wrap2, doJoin, listType);
    return true;
  }
  function doWrapInList(tr, range, wrappers, joinBefore, listType) {
    let content = Fragment.empty;
    for (let i2 = wrappers.length - 1; i2 >= 0; i2--)
      content = Fragment.from(wrappers[i2].type.create(wrappers[i2].attrs, content));
    tr.step(new ReplaceAroundStep(range.start - (joinBefore ? 2 : 0), range.end, range.start, range.end, new Slice(content, 0, 0), wrappers.length, true));
    let found2 = 0;
    for (let i2 = 0; i2 < wrappers.length; i2++)
      if (wrappers[i2].type == listType)
        found2 = i2 + 1;
    let splitDepth = wrappers.length - found2;
    let splitPos = range.start + wrappers.length - (joinBefore ? 2 : 0), parent = range.parent;
    for (let i2 = range.startIndex, e = range.endIndex, first = true; i2 < e; i2++, first = false) {
      if (!first && canSplit(tr.doc, splitPos, splitDepth)) {
        tr.split(splitPos, splitDepth);
        splitPos += 2 * splitDepth;
      }
      splitPos += parent.child(i2).nodeSize;
    }
    return tr;
  }
  function splitListItem(itemType, itemAttrs) {
    return function(state, dispatch) {
      let { $from, $to, node } = state.selection;
      if (node && node.isBlock || $from.depth < 2 || !$from.sameParent($to))
        return false;
      let grandParent = $from.node(-1);
      if (grandParent.type != itemType)
        return false;
      if ($from.parent.content.size == 0 && $from.node(-1).childCount == $from.indexAfter(-1)) {
        if ($from.depth == 3 || $from.node(-3).type != itemType || $from.index(-2) != $from.node(-2).childCount - 1)
          return false;
        if (dispatch) {
          let wrap2 = Fragment.empty;
          let depthBefore = $from.index(-1) ? 1 : $from.index(-2) ? 2 : 3;
          for (let d = $from.depth - depthBefore; d >= $from.depth - 3; d--)
            wrap2 = Fragment.from($from.node(d).copy(wrap2));
          let depthAfter = $from.indexAfter(-1) < $from.node(-2).childCount ? 1 : $from.indexAfter(-2) < $from.node(-3).childCount ? 2 : 3;
          wrap2 = wrap2.append(Fragment.from(itemType.createAndFill()));
          let start = $from.before($from.depth - (depthBefore - 1));
          let tr2 = state.tr.replace(start, $from.after(-depthAfter), new Slice(wrap2, 4 - depthBefore, 0));
          let sel = -1;
          tr2.doc.nodesBetween(start, tr2.doc.content.size, (node2, pos) => {
            if (sel > -1)
              return false;
            if (node2.isTextblock && node2.content.size == 0)
              sel = pos + 1;
          });
          if (sel > -1)
            tr2.setSelection(Selection.near(tr2.doc.resolve(sel)));
          dispatch(tr2.scrollIntoView());
        }
        return true;
      }
      let nextType = $to.pos == $from.end() ? grandParent.contentMatchAt(0).defaultType : null;
      let tr = state.tr.delete($from.pos, $to.pos);
      let types = nextType ? [itemAttrs ? { type: itemType, attrs: itemAttrs } : null, { type: nextType }] : void 0;
      if (!canSplit(tr.doc, $from.pos, 2, types))
        return false;
      if (dispatch)
        dispatch(tr.split($from.pos, 2, types).scrollIntoView());
      return true;
    };
  }
  function liftListItem(itemType) {
    return function(state, dispatch) {
      let { $from, $to } = state.selection;
      let range = $from.blockRange($to, (node) => node.childCount > 0 && node.firstChild.type == itemType);
      if (!range)
        return false;
      if (!dispatch)
        return true;
      if ($from.node(range.depth - 1).type == itemType)
        return liftToOuterList(state, dispatch, itemType, range);
      else
        return liftOutOfList(state, dispatch, range);
    };
  }
  function liftToOuterList(state, dispatch, itemType, range) {
    let tr = state.tr, end = range.end, endOfList = range.$to.end(range.depth);
    if (end < endOfList) {
      tr.step(new ReplaceAroundStep(end - 1, endOfList, end, endOfList, new Slice(Fragment.from(itemType.create(null, range.parent.copy())), 1, 0), 1, true));
      range = new NodeRange(tr.doc.resolve(range.$from.pos), tr.doc.resolve(endOfList), range.depth);
    }
    const target = liftTarget(range);
    if (target == null)
      return false;
    tr.lift(range, target);
    let $after = tr.doc.resolve(tr.mapping.map(end, -1) - 1);
    if (canJoin(tr.doc, $after.pos) && $after.nodeBefore.type == $after.nodeAfter.type)
      tr.join($after.pos);
    dispatch(tr.scrollIntoView());
    return true;
  }
  function liftOutOfList(state, dispatch, range) {
    let tr = state.tr, list = range.parent;
    for (let pos = range.end, i2 = range.endIndex - 1, e = range.startIndex; i2 > e; i2--) {
      pos -= list.child(i2).nodeSize;
      tr.delete(pos - 1, pos + 1);
    }
    let $start = tr.doc.resolve(range.start), item = $start.nodeAfter;
    if (tr.mapping.map(range.end) != range.start + $start.nodeAfter.nodeSize)
      return false;
    let atStart = range.startIndex == 0, atEnd = range.endIndex == list.childCount;
    let parent = $start.node(-1), indexBefore = $start.index(-1);
    if (!parent.canReplace(indexBefore + (atStart ? 0 : 1), indexBefore + 1, item.content.append(atEnd ? Fragment.empty : Fragment.from(list))))
      return false;
    let start = $start.pos, end = start + item.nodeSize;
    tr.step(new ReplaceAroundStep(start - (atStart ? 1 : 0), end + (atEnd ? 1 : 0), start + 1, end - 1, new Slice((atStart ? Fragment.empty : Fragment.from(list.copy(Fragment.empty))).append(atEnd ? Fragment.empty : Fragment.from(list.copy(Fragment.empty))), atStart ? 0 : 1, atEnd ? 0 : 1), atStart ? 0 : 1));
    dispatch(tr.scrollIntoView());
    return true;
  }
  function sinkListItem(itemType) {
    return function(state, dispatch) {
      let { $from, $to } = state.selection;
      let range = $from.blockRange($to, (node) => node.childCount > 0 && node.firstChild.type == itemType);
      if (!range)
        return false;
      let startIndex = range.startIndex;
      if (startIndex == 0)
        return false;
      let parent = range.parent, nodeBefore = parent.child(startIndex - 1);
      if (nodeBefore.type != itemType)
        return false;
      if (dispatch) {
        let nestedBefore = nodeBefore.lastChild && nodeBefore.lastChild.type == parent.type;
        let inner = Fragment.from(nestedBefore ? itemType.create() : null);
        let slice2 = new Slice(Fragment.from(itemType.create(null, Fragment.from(parent.type.create(null, inner)))), nestedBefore ? 3 : 1, 0);
        let before = range.start, after = range.end;
        dispatch(state.tr.step(new ReplaceAroundStep(before - (nestedBefore ? 3 : 1), after, before, after, slice2, 1, true)).scrollIntoView());
      }
      return true;
    };
  }

  // src/commands.js
  var TEXT_BLOCKS = ["paragraph", "heading", "html_textblock"];
  var INDENT_STEP = 40;
  function canSplitLines(node, schema2) {
    return node.type == schema2.nodes.paragraph || node.type == schema2.nodes.html_textblock;
  }
  function endOfSelectedLines(state, forList) {
    var _a;
    const { doc: doc3, schema: schema2, selection } = state;
    const { $from, $to } = selection;
    if (selection instanceof TextSelection && !selection.empty && $to.parentOffset == 0 && $to.parent.isTextblock) {
      let depth = $to.depth;
      while (depth > 1 && $to.index(depth - 1) == 0) depth--;
      const $boundary = doc3.resolve($to.before(depth));
      if (forList && !((_a = $boundary.nodeBefore) == null ? void 0 : _a.isTextblock)) return $boundary;
      const previous = Selection.findFrom($boundary, -1, true);
      if (previous && previous.to >= $from.pos) return previous.$to;
    }
    if (forList && selection instanceof AllSelection && canSplitLines(doc3.lastChild, schema2)) {
      const last = doc3.lastChild.lastChild;
      if (last && last.type == schema2.nodes.hard_break && !last.attrs.extra)
        return doc3.resolve($to.pos - 2);
    }
    return $to;
  }
  function splitSelectedLines(state, $end, listRange) {
    const { selection, schema: schema2 } = state;
    const { $from } = selection;
    if (!(selection instanceof TextSelection || selection instanceof AllSelection)) return null;
    const blocks = [];
    state.doc.nodesBetween($from.pos, $end.pos, (node, pos, parent) => {
      if (!node.isTextblock) return !listRange || parent != listRange.parent;
      if (canSplitLines(node, schema2)) blocks.push({ node, start: pos + 1 });
      return false;
    });
    let tr = null;
    for (const { node: block, start } of blocks.reverse()) {
      const first = Math.max(0, $from.pos - start);
      const last = Math.max(first, $end.pos - start - 1);
      const breaks = [];
      let before, after;
      block.forEach((node, offset) => {
        if (node.type != schema2.nodes.hard_break) return;
        if (offset >= first && offset + node.nodeSize == block.content.size) return;
        const lineBreak = { node, offset };
        if (offset < first) before = lineBreak;
        else if (offset < last) {
          if (listRange) breaks.push(lineBreak);
        } else if (!after) after = lineBreak;
      });
      if (before) breaks.unshift(before);
      if (after) breaks.push(after);
      if (!breaks.length) continue;
      const extra = __spreadValues({}, block.attrs.extra);
      delete extra.id;
      const attrs = __spreadProps(__spreadValues({}, block.attrs), { extra: Object.keys(extra).length ? extra : null });
      tr = tr || closeHistory(state.tr);
      for (const { node, offset } of breaks.reverse()) {
        const pos = start + offset;
        tr.split(pos + 1, 1, [{ type: block.type, attrs }]);
        if (!node.attrs.extra && !node.marks.length) tr.delete(pos, pos + 1);
      }
    }
    return tr;
  }
  function mapSelectedLines(tr, selection, $end) {
    const $from = tr.doc.resolve(tr.mapping.map(selection.from, 1));
    const $to = tr.doc.resolve(tr.mapping.map($end.pos, selection.empty ? 1 : -1));
    if (selection instanceof TextSelection) {
      const forward = selection.anchor <= selection.head;
      const $textEnd = $to.parent.inlineContent ? $to : tr.doc.resolve(tr.mapping.map(selection.to, -1));
      tr.setSelection(new TextSelection(forward ? $from : $textEnd, forward ? $textEnd : $from));
    }
    return { $from, $to };
  }
  function canSplitListStart(state, range) {
    const { schema: schema2, selection } = state;
    const { $from } = selection;
    if (!(selection instanceof TextSelection) || range.startIndex != 0 || range.parent.type != schema2.nodes.list_item || range.depth != $from.depth - 1 || !canSplitLines($from.parent, schema2)) return false;
    for (let i2 = 0; i2 < $from.index(); i2++) {
      if ($from.parent.child(i2).type == schema2.nodes.hard_break) return true;
    }
    return false;
  }
  function cutsThroughContainer($pos, depth, atStart) {
    if ($pos.depth <= depth || $pos.node(depth + 1).isTextblock) return false;
    for (let d = depth + 1; d < $pos.depth; d++) {
      const edge2 = atStart ? 0 : $pos.node(d).childCount - 1;
      if ($pos.index(d) != edge2) return true;
    }
    const edge = atStart ? 0 : $pos.parent.content.size;
    return $pos.parentOffset != edge;
  }
  function listSelectedLines(listType) {
    return (state, dispatch) => {
      const { selection } = state;
      const $end = endOfSelectedLines(state, true);
      const originalRange = selection.$from.blockRange($end);
      if (!originalRange) return false;
      const { $from, $to, depth: originalDepth } = originalRange;
      if (cutsThroughContainer($from, originalDepth, true) || cutsThroughContainer($to, originalDepth, false)) return false;
      const canWrap = wrapRangeInList(null, originalRange, listType);
      if (!canWrap && !canSplitListStart(state, originalRange)) return false;
      if (canWrap && !dispatch) return true;
      const split2 = splitSelectedLines(state, $end, originalRange);
      if (!split2 && !canWrap) return false;
      const tr = split2 || state.tr;
      const mapped = split2 && mapSelectedLines(tr, selection, $end);
      const range = mapped ? mapped.$from.blockRange(mapped.$to) : originalRange;
      if (!range) return false;
      if (!dispatch) return wrapRangeInList(null, range, listType);
      const { depth, parent, startIndex, endIndex } = range;
      if (split2 && startIndex == 0 && endIndex < parent.childCount && depth >= 2 && range.$from.node(depth - 1).type.compatibleContent(listType)) {
        tr.wrap(range, [{ type: listType }, { type: state.schema.nodes.list_item }]);
        let pos = range.end + 2;
        for (let i2 = endIndex - 1; i2 > startIndex; i2--) {
          pos -= parent.child(i2).nodeSize;
          tr.split(pos);
        }
      } else if (!wrapRangeInList(tr, range, listType)) return false;
      dispatch(tr.scrollIntoView());
      return true;
    };
  }
  function styledBlocks(state) {
    const found2 = [];
    const seen = /* @__PURE__ */ new Set();
    state.selection.ranges.forEach((range) => {
      state.doc.nodesBetween(range.$from.pos, range.$to.pos, (node, pos) => {
        if (TEXT_BLOCKS.indexOf(node.type.name) < 0) return true;
        if (!seen.has(pos)) {
          seen.add(pos);
          found2.push({ node, pos });
        }
        return false;
      });
    });
    return found2;
  }
  function updateBlockStyle(tr, dispatch, prop, update, alsoRemove) {
    const blocks = styledBlocks(tr);
    let changed = false;
    blocks.forEach(({ node, pos }) => {
      const current = getStyleProp(styleOfExtra(node.attrs.extra), prop);
      const value = update(current, node, pos);
      if (value === void 0) return;
      const extra = extraWithStyle(node.attrs.extra, prop, value, alsoRemove);
      if (extra === void 0) return;
      tr.setNodeMarkup(pos, null, Object.assign({}, node.attrs, { extra }));
      changed = true;
    });
    if (!changed) return false;
    if (dispatch) dispatch(tr.scrollIntoView());
    return true;
  }
  function ownAlignment(node) {
    const extra = node.attrs.extra;
    if (node.type.name == "html_mixed")
      return wrapperAlignment(wrapperAttrs(extra)) || (node.attrs.tag == "center" ? "center" : null);
    const candidates = [getStyleProp(styleOfExtra(extra), "text-align")];
    if (extra && node.type.name != "table") candidates.push(extra.align);
    if (node.attrs.tag == "center") candidates.push("center");
    for (const value of candidates) {
      const align = String(value || "").toLowerCase();
      if (ALIGNMENTS.indexOf(align) >= 0) return align;
    }
    if (extra && String(extra.dir || "").toLowerCase() == "rtl") return "right";
    return null;
  }
  function inheritedAlignment(doc3, pos) {
    const $pos = doc3.resolve(pos);
    for (let d = $pos.depth; d > 0; d--) {
      const value = ownAlignment($pos.node(d));
      if (value) return value;
    }
    return "left";
  }
  function blockAlignment(state) {
    const { $from } = state.selection;
    if (TEXT_BLOCKS.indexOf($from.parent.type.name) < 0) return null;
    return ownAlignment($from.parent) || inheritedAlignment(state.doc, $from.before());
  }
  function setAlignment(value) {
    return (state, dispatch) => {
      if (!styledBlocks(state).length) return false;
      if (!dispatch) return true;
      const $end = endOfSelectedLines(state);
      const split2 = splitSelectedLines(state, $end);
      const tr = split2 || state.tr;
      if (split2 || $end != state.selection.$to) mapSelectedLines(tr, state.selection, $end);
      updateBlockStyle(
        tr,
        dispatch,
        "text-align",
        (current, node, pos) => {
          if (value != "left") return value;
          const extra = node.attrs.extra;
          const rtl = extra && String(extra.dir || "").toLowerCase() == "rtl";
          return rtl || inheritedAlignment(tr.doc, pos) != "left" ? "left" : null;
        },
        ["align"]
      );
      return true;
    };
  }
  function marginPx(value) {
    if (value == null) return 0;
    const m = /^(\d+(?:\.\d+)?)px$/i.exec(String(value).trim());
    return m ? +m[1] : null;
  }
  function inList(state, schema2) {
    const { $from } = state.selection;
    for (let d = $from.depth; d > 0; d--) {
      const type = $from.node(d).type;
      if (type == schema2.nodes.list_item) return true;
      if (type.spec.tableRole == "cell" || type.spec.tableRole == "header_cell") return false;
    }
    return false;
  }
  function indent(schema2, noMargins) {
    const sink = sinkListItem(schema2.nodes.list_item);
    return (state, dispatch) => {
      if (inList(state, schema2)) return sink(state, dispatch);
      if (noMargins && noMargins()) return false;
      return updateBlockStyle(state.tr, dispatch, "margin-left", (current) => {
        const px = marginPx(current);
        return px == null ? void 0 : px + INDENT_STEP + "px";
      });
    };
  }
  function outdent(schema2, noMargins) {
    const liftItem = liftListItem(schema2.nodes.list_item);
    const unmargin = (state, dispatch) => updateBlockStyle(state.tr, dispatch, "margin-left", (current) => {
      const px = marginPx(current);
      if (!px) return void 0;
      return px - INDENT_STEP > 0 ? px - INDENT_STEP + "px" : null;
    });
    return (state, dispatch) => {
      if (inList(state, schema2)) return liftItem(state, dispatch);
      if (!(noMargins && noMargins()) && unmargin(state, dispatch)) return true;
      const { $from, $to } = state.selection;
      const range = $from.blockRange($to);
      const type = range && range.parent.type;
      if (type == schema2.nodes.cut || type == schema2.nodes.details) return false;
      return lift2(state, dispatch);
    };
  }
  var NO_STYLE = { color: null, background: null, fontSize: null };
  function hasStyle(attrs) {
    return !!(attrs.color || attrs.background || attrs.fontSize);
  }
  function currentTextStyle(state, schema2) {
    const type = schema2.marks.text_style;
    const { $from, empty: empty2 } = state.selection;
    const marks2 = empty2 ? state.storedMarks || $from.marks() : $from.marksAcross(state.selection.$to) || $from.marks();
    const mark = type.isInSet(marks2 || []);
    return mark ? mark.attrs : NO_STYLE;
  }
  var OLD_MARKUP = {
    color: { prop: "color", fontAttr: "color" },
    background: { prop: "background-color", fontAttr: null },
    fontSize: { prop: "font-size", fontAttr: "size" }
  };
  function withoutOldSettings(marks2, schema2, changes) {
    const out = [];
    marks2.forEach((mark) => {
      if (mark.type != schema2.marks.html_mark && mark.type != schema2.marks.html_mark_inner)
        return out.push(mark);
      let extra = mark.attrs.extra;
      Object.keys(changes).forEach((name) => {
        const old = OLD_MARKUP[name];
        if (!old || extra === void 0) return;
        extra = extraWithStyle(
          extra,
          old.prop,
          null,
          mark.attrs.tag == "font" && old.fontAttr ? [old.fontAttr] : []
        );
      });
      if (extra === void 0 || JSON.stringify(extra) == JSON.stringify(mark.attrs.extra))
        return out.push(mark);
      const tag = mark.attrs.tag;
      if (extra || tag != "span" && tag != "font") out.push(mark.type.create({ tag, extra }));
    });
    return out;
  }
  function styledMarks(marks2, schema2, changes) {
    const type = schema2.marks.text_style;
    const current = type.isInSet(marks2);
    const attrs = Object.assign({}, NO_STYLE, current && current.attrs, changes);
    const rest = type.removeFromSet(withoutOldSettings(marks2, schema2, changes));
    return hasStyle(attrs) ? type.create(attrs).addToSet(rest) : rest;
  }
  function setTextStyle(schema2, name, value) {
    return setTextStyles(schema2, { [name]: value });
  }
  function setTextStyles(schema2, changes) {
    const type = schema2.marks.text_style;
    return (state, dispatch) => {
      const { $from, empty: empty2 } = state.selection;
      if (empty2 && $from.parent.type.spec.code) return false;
      if (!dispatch) return true;
      const tr = state.tr;
      if (empty2) {
        tr.setStoredMarks(styledMarks(state.storedMarks || $from.marks(), schema2, changes));
      } else {
        state.selection.ranges.forEach((range) => {
          const from2 = range.$from.pos;
          const to = range.$to.pos;
          state.doc.nodesBetween(from2, to, (node, pos, parent) => {
            if (!node.isText) return true;
            if (!parent.type.allowsMarkType(type)) return false;
            const start = Math.max(pos, from2);
            const end = Math.min(pos + node.nodeSize, to);
            const marks2 = styledMarks(node.marks, schema2, changes);
            if (!Mark.sameSet(marks2, node.marks))
              tr.replaceWith(
                start,
                end,
                schema2.text(node.text.slice(start - pos, end - pos), marks2)
              );
            return false;
          });
        });
      }
      dispatch(tr.scrollIntoView());
      return true;
    };
  }
  var NEW_TABLE = { border: "1", cellpadding: "4", style: "border-collapse: collapse;" };
  function insertTable(schema2, rows, cols) {
    return (state, dispatch) => {
      const { $from } = state.selection;
      if (state.selection instanceof CellSelection || $from.parent.type.spec.code) return false;
      if (!dispatch) return true;
      const { table, table_row, table_cell, paragraph } = schema2.nodes;
      const rowNodes = [];
      for (let r = 0; r < rows; r++) {
        const cells = [];
        for (let c = 0; c < cols; c++) cells.push(table_cell.create(null, paragraph.create()));
        rowNodes.push(table_row.create(null, cells));
      }
      const tr = state.tr.replaceSelectionWith(table.create({ extra: NEW_TABLE }, rowNodes));
      const start = tr.steps.length ? tr.steps[tr.steps.length - 1].from : $from.pos;
      let target = null;
      tr.doc.nodesBetween(start, tr.doc.content.size, (node, pos) => {
        if (target != null) return false;
        if (node.type == table && pos >= start) {
          target = pos + 4;
          return false;
        }
        return true;
      });
      if (target != null) tr.setSelection(TextSelection.create(tr.doc, target));
      dispatch(tr.scrollIntoView());
      return true;
    };
  }
  function insertCut(schema2) {
    const wrap2 = wrapIn(schema2.nodes.cut);
    return (state, dispatch) => {
      const { $from, $to, empty: empty2 } = state.selection;
      const para = $from.parent;
      const inOne = para.type == schema2.nodes.paragraph && $from.sameParent($to) && para.content.size > 0;
      const start = $from.start();
      const end = $from.end();
      const lead = inOne && $from.pos > start;
      const tail = inOne && !empty2 && $to.pos < end;
      if (!lead) return wrap2(state, dispatch);
      const $para = state.doc.resolve($from.before());
      if (!$para.parent.canReplaceWith($para.index(), $para.index(), schema2.nodes.cut))
        return false;
      if (!dispatch) return true;
      const tr = state.tr;
      if (tail) tr.split($to.pos);
      tr.split($from.pos);
      const $inside = tr.doc.resolve($from.pos + 2);
      const range = $inside.blockRange();
      tr.setNodeMarkup(range.start, schema2.nodes.paragraph);
      tr.wrap(range, [{ type: schema2.nodes.cut, attrs: { lead: true, tail } }]);
      tr.setSelection(TextSelection.create(tr.doc, $from.pos + 3));
      dispatch(tr.scrollIntoView());
      return true;
    };
  }
  function insertDetails(schema2, label) {
    const { details, details_summary: summary, html_block, ordered_list } = schema2.nodes;
    const splittable = ($pos) => $pos.parent.isTextblock && $pos.parent.type != html_block;
    return (state, dispatch) => {
      const { selection } = state;
      const { empty: empty2 } = selection;
      let { $from, $to } = selection;
      if (selection instanceof CellSelection) return false;
      if ($from.parent.type == summary || $to.parent.type == summary) return false;
      if (!empty2 && $from.parent.isTextblock && $from.parentOffset == $from.parent.content.size) {
        const next = Selection.findFrom(state.doc.resolve($from.after()), 1, true);
        if (next && next.$from.pos <= $to.pos) $from = next.$from;
      }
      if (!empty2 && $to.parent.isTextblock && $to.parentOffset == 0) {
        const prev = Selection.findFrom(state.doc.resolve($to.before()), -1, true);
        if (prev && prev.$from.pos >= $from.pos) $to = prev.$from;
      }
      const tr = state.tr;
      let from2 = $from.pos;
      let to = $to.pos;
      if (!empty2 && splittable($to) && $to.parentOffset > 0 && to < $to.end()) tr.split(to);
      if (splittable($from) && $from.parentOffset > 0) {
        tr.split(from2);
        from2 += 2;
        to = empty2 ? from2 : to + 2;
      }
      let $start = tr.doc.resolve(from2);
      let $end = tr.doc.resolve(to);
      let range = $start.blockRange($end);
      while (range && !range.parent.canReplaceWith(range.startIndex, range.endIndex, details)) {
        const { parent: list, startIndex, endIndex, depth } = range;
        if (list.type.contentMatch.matchType(schema2.nodes.list_item)) {
          const split2 = (pos, index) => {
            tr.split(pos);
            if (list.type == ordered_list)
              tr.setNodeMarkup(pos + 1, null, __spreadProps(__spreadValues({}, list.attrs), {
                start: list.attrs.start + index
              }));
          };
          if (endIndex < list.childCount) split2(range.end, endIndex);
          if (startIndex > 0) {
            split2(range.start, startIndex);
            from2 += 2;
            to += 2;
          }
          $start = tr.doc.resolve(from2);
          $end = tr.doc.resolve(to);
        }
        range = depth ? new NodeRange($start, $end, depth - 1) : null;
      }
      if (!range) return false;
      if (!dispatch) return true;
      const body = tr.doc.slice(range.start, range.end).content;
      const title = summary.create(null, label ? schema2.text(label) : null);
      tr.replaceWith(range.start, range.end, details.create(null, [title].concat(body.content)));
      const text = range.start + 2;
      tr.setSelection(TextSelection.create(tr.doc, text, text + title.content.size));
      dispatch(tr.scrollIntoView());
      return true;
    };
  }
  function leaveSummary(schema2) {
    return (state, dispatch) => {
      const { $from } = state.selection;
      if ($from.parent.type != schema2.nodes.details_summary) return false;
      if (dispatch) {
        const next = Selection.near(state.doc.resolve($from.after()), 1);
        dispatch(state.tr.setSelection(next).scrollIntoView());
      }
      return true;
    };
  }
  function backspaceInDetails(schema2) {
    const { details, details_summary: summary, paragraph } = schema2.nodes;
    return (state, dispatch) => {
      const { $from, empty: empty2 } = state.selection;
      if (!empty2 || $from.parentOffset > 0) return false;
      const depth = $from.depth - 1;
      const section = depth > 0 && $from.node(depth);
      if (!section || section.type != details || $from.index(depth) > 1) return false;
      if (!dispatch) return true;
      const start = $from.before(depth);
      const tr = state.tr;
      if ($from.parent.type == summary) {
        const nodes2 = section.content.content.slice(1);
        if ($from.parent.content.size)
          nodes2.unshift(paragraph.create(null, $from.parent.content));
        tr.replaceWith(start, start + section.nodeSize, nodes2);
        tr.setSelection(Selection.near(tr.doc.resolve(start), 1));
      } else {
        tr.setSelection(TextSelection.create(tr.doc, $from.before() - 1));
      }
      dispatch(tr.scrollIntoView());
      return true;
    };
  }
  function deleteInSummary(schema2) {
    return (state) => {
      const { $from, empty: empty2 } = state.selection;
      return empty2 && $from.parent.type == schema2.nodes.details_summary && $from.parentOffset == $from.parent.content.size;
    };
  }
  function backspaceAfterDetails(schema2) {
    return (state, dispatch) => {
      const { $from, empty: empty2 } = state.selection;
      if (!empty2 || $from.parentOffset > 0) return false;
      let depth = $from.depth;
      while (depth > 0 && $from.index(depth - 1) == 0) {
        if ($from.node(depth).type.spec.isolating) return false;
        depth--;
      }
      if (!depth) return false;
      const $cut = state.doc.resolve($from.before(depth));
      if ($cut.nodeBefore.type != schema2.nodes.details) return false;
      if (!dispatch) return true;
      const tr = state.tr;
      const range = depth < $from.depth && $from.blockRange();
      const target = range ? liftTarget(range) : null;
      if (target != null) {
        tr.lift(range, target);
      } else {
        if (depth == $from.depth && !$from.parent.content.size)
          tr.delete($from.before(), $from.after());
        tr.setSelection(Selection.findFrom(tr.doc.resolve($cut.pos), -1));
      }
      dispatch(tr.scrollIntoView());
      return true;
    };
  }
  function deleteAtDetailsEnd(schema2) {
    return (state, dispatch) => {
      const { $from, empty: empty2 } = state.selection;
      if (!empty2 || $from.parentOffset < $from.parent.content.size) return false;
      let depth = $from.depth;
      let inSection = false;
      while (depth > 0 && $from.index(depth - 1) == $from.node(depth - 1).childCount - 1) {
        if ($from.node(depth).type.spec.isolating) return false;
        if ($from.node(depth).type == schema2.nodes.details) inSection = true;
        depth--;
      }
      if (!depth) return false;
      if ($from.node(depth).type == schema2.nodes.details) inSection = true;
      if (!inSection) return false;
      const end = $from.after(depth);
      const next = state.doc.nodeAt(end);
      if (dispatch && next.isTextblock && !next.content.size)
        dispatch(state.tr.delete(end, end + next.nodeSize));
      return true;
    };
  }
  function unjoinCut(schema2) {
    const cutType = schema2.nodes.cut;
    return (state, dispatch) => {
      const { $from, empty: empty2 } = state.selection;
      if (!empty2 || $from.parentOffset > 0) return false;
      const index = $from.index($from.depth - 1);
      const container = $from.node($from.depth - 1);
      const prev = index > 0 ? container.child(index - 1) : null;
      if (prev && prev.type == cutType && prev.attrs.tail) {
        if (dispatch) {
          const pos = $from.before() - prev.nodeSize;
          dispatch(state.tr.setNodeMarkup(pos, null, Object.assign({}, prev.attrs, { tail: false, tailSpace: false })));
        }
        return true;
      }
      for (let d = $from.depth - 1; d > 0; d--) {
        if ($from.index(d) != 0) return false;
        const node = $from.node(d);
        if (node.type == cutType) {
          if (!node.attrs.lead) return false;
          if (dispatch) {
            const attrs = Object.assign({}, node.attrs, { lead: false, leadSpace: false });
            dispatch(state.tr.setNodeMarkup($from.before(d), null, attrs));
          }
          return true;
        }
      }
      return false;
    };
  }
  function cutJoins(schema2) {
    const cutType = schema2.nodes.cut;
    const para = schema2.nodes.paragraph;
    return new Plugin({
      key: new PluginKey("cutJoins"),
      appendTransaction(transactions, oldState, newState) {
        if (!transactions.some((tr2) => tr2.docChanged)) return null;
        let tr = null;
        newState.doc.descendants((node, pos, parent, index) => {
          if (node.type != cutType || !(node.attrs.lead || node.attrs.tail)) return true;
          const before = index > 0 ? parent.child(index - 1) : null;
          const after = index + 1 < parent.childCount ? parent.child(index + 1) : null;
          const lead = node.attrs.lead && !!before && before.type == para;
          const tail = node.attrs.tail && !!after && after.type == para;
          if (lead != node.attrs.lead || tail != node.attrs.tail) {
            tr = tr || newState.tr;
            tr.setNodeMarkup(pos, null, Object.assign({}, node.attrs, {
              lead,
              tail,
              leadSpace: lead && node.attrs.leadSpace,
              tailSpace: tail && node.attrs.tailSpace
            }));
          }
          return true;
        });
        return tr;
      }
    });
  }
  function exitCodeOnBlankLine(schema2) {
    return (state, dispatch) => {
      const { $head, empty: empty2 } = state.selection;
      const block = $head.parent;
      if (!empty2 || !block.type.spec.code) return false;
      if ($head.parentOffset != block.content.size || !block.textContent.endsWith("\n")) return false;
      const above = $head.node(-1);
      const after = $head.indexAfter(-1);
      const paragraph = schema2.nodes.paragraph;
      if (!above.canReplaceWith(after, after, paragraph)) return false;
      if (dispatch) {
        const tr = state.tr.delete($head.pos - 1, $head.pos);
        const pos = tr.mapping.map($head.after());
        tr.insert(pos, paragraph.create());
        tr.setSelection(Selection.near(tr.doc.resolve(pos + 1)));
        dispatch(tr.scrollIntoView());
      }
      return true;
    };
  }

  // src/mentions.js
  var key = new PluginKey("dwMentions");
  var MAX_ITEMS = 8;
  var circle = null;
  var circleFetch = null;
  function loadCircle(url) {
    if (!circleFetch) {
      circleFetch = fetch(url).then((res) => res.ok ? res.json() : { circle: [] }).then((data) => {
        circle = data.circle || [];
      }).catch(() => {
        circle = [];
      });
    }
    return circleFetch;
  }
  function getMatch(state) {
    const sel = state.selection;
    if (!sel.empty || !sel.$cursor) return null;
    const $cursor = sel.$cursor;
    if ($cursor.parent.type.spec.code) return null;
    const textBefore = $cursor.parent.textBetween(
      Math.max(0, $cursor.parentOffset - 40),
      $cursor.parentOffset,
      "\0",
      "\0"
    );
    const match = /(?:^|[\s(])@([\w-][\w.-]{0,39})$/.exec(textBefore);
    if (!match) return null;
    const from2 = $cursor.pos - match[1].length - 1;
    return { from: from2, to: $cursor.pos, query: match[1] };
  }
  function canonicalLocal(name) {
    return name.toLowerCase().replace(/-/g, "_");
  }
  function suggestionsFor(query, sites) {
    const ext = /^([\w-]+)\.([\w.-]*)$/.exec(query);
    if (ext && sites && sites.length) {
      const uname = ext[1];
      const prefix = ext[2].toLowerCase();
      const matched = sites.filter((d) => d.indexOf(prefix) == 0).sort().slice(0, MAX_ITEMS);
      if (matched.length)
        return matched.map((d) => ({ username: uname, site: d, external: true }));
    }
    const q = canonicalLocal(query);
    let items = [];
    if (circle && q.length) {
      const starts = [], contains = [];
      circle.forEach((u) => {
        const name = u.username.toLowerCase();
        if (name.indexOf(q) == 0) starts.push(u);
        else if (name.indexOf(q) > 0) contains.push(u);
      });
      items = starts.concat(contains).slice(0, MAX_ITEMS);
    }
    if (/^[a-z0-9_]+$/.test(q) && !items.some((u) => u.username.toLowerCase() == q))
      items.push({ username: q, literal: true });
    return items;
  }
  var MentionDropdown = class {
    constructor(view, options) {
      this.view = view;
      this.options = options;
      this.items = [];
      this.index = 0;
      this.match = null;
      this.dom = document.createElement("div");
      this.dom.className = "dw-editor-mentions";
      this.dom.setAttribute("role", "listbox");
      this.dom.style.display = "none";
      document.body.appendChild(this.dom);
      this.dom.addEventListener("mousedown", (e) => {
        const item = e.target.closest("[data-index]");
        if (!item) return;
        e.preventDefault();
        this.select(+item.getAttribute("data-index"));
      });
      view.dom.addEventListener("blur", () => this.hide());
    }
    update(view) {
      this.view = view;
      const match = getMatch(view.state);
      const suppressed = match && key.getState(view.state) == match.from;
      if (!match || suppressed || !view.hasFocus()) {
        this.hide();
        return;
      }
      if (!circle) {
        loadCircle(this.options.circleUrl).then(() => {
          if (this.view.hasFocus()) this.update(this.view);
        });
      }
      const prevQuery = this.match && this.match.query;
      this.match = match;
      this.items = suggestionsFor(match.query, this.options.sites);
      if (match.query != prevQuery) this.index = 0;
      if (this.index >= this.items.length) this.index = 0;
      if (!this.items.length) {
        this.hide();
        return;
      }
      this.render();
    }
    render() {
      this.dom.textContent = "";
      this.items.forEach((item, i2) => {
        const row = document.createElement("div");
        row.className = "dw-editor-mention-item" + (i2 == this.index ? " dw-editor-mention-active" : "");
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", i2 == this.index ? "true" : "false");
        row.setAttribute("data-index", String(i2));
        const name = document.createElement("span");
        name.textContent = item.username;
        row.appendChild(name);
        const note = document.createElement("span");
        note.className = "dw-editor-mention-note";
        if (item.external) note.textContent = item.site;
        else if (item.literal) note.textContent = this.options.strings.mentionLiteral;
        else if (item.journaltype == "C") note.textContent = this.options.strings.mentionCommunity;
        if (note.textContent) row.appendChild(note);
        this.dom.appendChild(row);
      });
      const coords = this.view.coordsAtPos(this.match.from);
      this.dom.style.display = "block";
      this.dom.style.left = coords.left + window.scrollX + "px";
      this.dom.style.top = coords.bottom + window.scrollY + 2 + "px";
      this.visible = true;
    }
    hide() {
      this.match = null;
      this.visible = false;
      this.dom.style.display = "none";
    }
    move(dir) {
      this.index = (this.index + dir + this.items.length) % this.items.length;
      this.render();
    }
    select(index) {
      const item = this.items[index];
      const match = this.match;
      if (!item || !match) return;
      const view = this.view;
      const userNode = view.state.schema.nodes.user.create(
        item.external ? { name: item.username, site: item.site } : { name: item.username, ctype: item.journaltype || "P" }
      );
      view.dispatch(
        view.state.tr.replaceWith(match.from, match.to, [
          userNode,
          view.state.schema.text(" ")
        ])
      );
      view.focus();
    }
    suppress() {
      const view = this.view;
      view.dispatch(view.state.tr.setMeta(key, this.match.from));
      view.focus();
    }
    destroy() {
      this.dom.remove();
    }
  };
  function mentionsPlugin(options) {
    let dropdown = null;
    return new Plugin({
      key,
      // Plugin state: the match position the user dismissed with Escape
      // (so it doesn't pop right back open), or null.
      state: {
        init: () => null,
        apply(tr, value) {
          const meta = tr.getMeta(key);
          if (meta !== void 0) return meta;
          return value == null ? null : tr.mapping.map(value);
        }
      },
      view(editorView) {
        dropdown = new MentionDropdown(editorView, options);
        return {
          update: (view) => dropdown.update(view),
          destroy: () => {
            dropdown.destroy();
            dropdown = null;
          }
        };
      },
      props: {
        handleKeyDown(view, event) {
          if (!dropdown || !dropdown.visible) return false;
          if (event.key == "ArrowDown") {
            dropdown.move(1);
            return true;
          }
          if (event.key == "ArrowUp") {
            dropdown.move(-1);
            return true;
          }
          if (event.key == "Enter" || event.key == "Tab") {
            dropdown.select(dropdown.index);
            return true;
          }
          if (event.key == "Escape") {
            dropdown.suppress();
            return true;
          }
          return false;
        }
      }
    });
  }

  // node_modules/prosemirror-inputrules/dist/index.js
  var InputRule = class {
    /**
    Create an input rule. The rule applies when the user typed
    something and the text directly in front of the cursor matches
    `match`, which should end with `$`.
    
    The `handler` can be a string, in which case the matched text, or
    the first matched group in the regexp, is replaced by that
    string.
    
    Or a it can be a function, which will be called with the match
    array produced by
    [`RegExp.exec`](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/RegExp/exec),
    as well as the start and end of the matched range, and which can
    return a [transaction](https://prosemirror.net/docs/ref/#state.Transaction) that describes the
    rule's effect, or null to indicate the input was not handled.
    */
    constructor(match, handler, options = {}) {
      this.match = match;
      this.match = match;
      this.handler = typeof handler == "string" ? stringHandler(handler) : handler;
      this.undoable = options.undoable !== false;
      this.inCode = options.inCode || false;
      this.inCodeMark = options.inCodeMark !== false;
    }
  };
  function stringHandler(string) {
    return function(state, match, start, end) {
      let insert = string;
      if (match[1]) {
        let offset = match[0].lastIndexOf(match[1]);
        insert += match[0].slice(offset + match[1].length);
        start += offset;
        let cutOff = start - end;
        if (cutOff > 0) {
          insert = match[0].slice(offset - cutOff, offset) + insert;
          start = end;
        }
      }
      return state.tr.insertText(insert, start, end);
    };
  }
  var MAX_MATCH = 500;
  function inputRules({ rules }) {
    let plugin = new Plugin({
      state: {
        init() {
          return null;
        },
        apply(tr, prev) {
          let stored = tr.getMeta(this);
          if (stored)
            return stored;
          return tr.selectionSet || tr.docChanged ? null : prev;
        }
      },
      props: {
        handleTextInput(view, from2, to, text) {
          return run(view, from2, to, text, rules, plugin);
        },
        handleDOMEvents: {
          compositionend: (view) => {
            setTimeout(() => {
              let { $cursor } = view.state.selection;
              if ($cursor)
                run(view, $cursor.pos, $cursor.pos, "", rules, plugin);
            });
          }
        }
      },
      isInputRules: true
    });
    return plugin;
  }
  function run(view, from2, to, text, rules, plugin) {
    if (view.composing)
      return false;
    let state = view.state, $from = state.doc.resolve(from2);
    let textBefore = $from.parent.textBetween(Math.max(0, $from.parentOffset - MAX_MATCH), $from.parentOffset, null, "\uFFFC") + text;
    for (let i2 = 0; i2 < rules.length; i2++) {
      let rule = rules[i2];
      if (!rule.inCodeMark && $from.marks().some((m) => m.type.spec.code))
        continue;
      if ($from.parent.type.spec.code) {
        if (!rule.inCode)
          continue;
      } else if (rule.inCode === "only") {
        continue;
      }
      let match = rule.match.exec(textBefore);
      if (!match || match[0].length < text.length)
        continue;
      let startPos = from2 - (match[0].length - text.length);
      if (!rule.inCodeMark) {
        let hasMark = false;
        state.doc.nodesBetween(startPos, $from.pos, (node) => {
          if (node.isInline && node.marks.some((m) => m.type.spec.code))
            hasMark = true;
        });
        if (hasMark)
          continue;
      }
      let tr = rule.handler(state, match, startPos, to);
      if (!tr)
        continue;
      if (rule.undoable)
        tr.setMeta(plugin, { transform: tr, from: from2, to, text });
      view.dispatch(tr);
      return true;
    }
    return false;
  }
  var undoInputRule = (state, dispatch) => {
    let plugins = state.plugins;
    for (let i2 = 0; i2 < plugins.length; i2++) {
      let plugin = plugins[i2], undoable;
      if (plugin.spec.isInputRules && (undoable = plugin.getState(state))) {
        if (dispatch) {
          let tr = state.tr, toUndo = undoable.transform;
          for (let j = toUndo.steps.length - 1; j >= 0; j--)
            tr.step(toUndo.steps[j].invert(toUndo.docs[j]));
          if (undoable.text) {
            let marks2 = tr.doc.resolve(undoable.from).marks();
            tr.replaceWith(undoable.from, undoable.to, state.schema.text(undoable.text, marks2));
          } else {
            tr.delete(undoable.from, undoable.to);
          }
          dispatch(tr);
        }
        return true;
      }
    }
    return false;
  };
  var emDash = new InputRule(/--$/, "\u2014", { inCodeMark: false });
  var ellipsis = new InputRule(/\.\.\.$/, "\u2026", { inCodeMark: false });
  var openDoubleQuote = new InputRule(/(?:^|[\s\{\[\(\<'"\u2018\u201C])(")$/, "\u201C", { inCodeMark: false });
  var closeDoubleQuote = new InputRule(/"$/, "\u201D", { inCodeMark: false });
  var openSingleQuote = new InputRule(/(?:^|[\s\{\[\(\<'"\u2018\u201C])(')$/, "\u2018", { inCodeMark: false });
  var closeSingleQuote = new InputRule(/'$/, "\u2019", { inCodeMark: false });
  function wrappingInputRule(regexp, nodeType, getAttrs = null, joinPredicate) {
    return new InputRule(regexp, (state, match, start, end) => {
      let attrs = getAttrs instanceof Function ? getAttrs(match) : getAttrs;
      let tr = state.tr.delete(start, end);
      let $start = tr.doc.resolve(start), range = $start.blockRange(), wrapping = range && findWrapping(range, nodeType, attrs);
      if (!wrapping)
        return null;
      tr.wrap(range, wrapping);
      let before = tr.doc.resolve(start - 1).nodeBefore;
      if (before && before.type == nodeType && canJoin(tr.doc, start - 1) && (!joinPredicate || joinPredicate(match, before)))
        tr.join(start - 1);
      return tr;
    });
  }
  function textblockTypeInputRule(regexp, nodeType, getAttrs = null) {
    return new InputRule(regexp, (state, match, start, end) => {
      let $start = state.doc.resolve(start);
      let attrs = getAttrs instanceof Function ? getAttrs(match) : getAttrs;
      if (!$start.node(-1).canReplaceWith($start.index(-1), $start.indexAfter(-1), nodeType))
        return null;
      return state.tr.delete(start, end).setBlockType(start, start, nodeType, attrs);
    });
  }

  // src/inputrules.js
  function markInputRule(regexp, markType) {
    return new InputRule(regexp, (state, match, start, end) => {
      const code2 = markType.schema.marks.code;
      const $start = state.doc.resolve(start);
      if (code2.isInSet(state.storedMarks || state.selection.$from.marks()) || code2.isInSet($start.marks()) || state.doc.rangeHasMark(start, end, code2))
        return null;
      const fullStart = start + match[0].indexOf(match[1]);
      const textStart = fullStart + match[1].indexOf(match[2]);
      const textEnd = textStart + match[2].length;
      let tr = state.tr;
      if (textEnd < end) tr.delete(textEnd, end);
      if (textStart > fullStart) tr.delete(fullStart, textStart);
      tr.addMark(fullStart, fullStart + match[2].length, markType.create());
      tr.removeStoredMark(markType);
      return tr;
    });
  }
  function buildInputRules(schema2) {
    const rules = [
      wrappingInputRule(/^\s*>\s$/, schema2.nodes.blockquote),
      wrappingInputRule(
        /^(\d+)\.\s$/,
        schema2.nodes.ordered_list,
        (match) => ({ start: +match[1] }),
        (match, node) => node.childCount + node.attrs.start == +match[1]
      ),
      wrappingInputRule(/^\s*([-+*])\s$/, schema2.nodes.bullet_list),
      textblockTypeInputRule(/^```$/, schema2.nodes.code_block),
      textblockTypeInputRule(/^(#{1,4})\s$/, schema2.nodes.heading, (match) => ({
        level: match[1].length
      })),
      markInputRule(/(\*\*([^*\s][^*]*[^*\s]|[^*\s])\*\*)$/, schema2.marks.strong),
      markInputRule(/(?:^|[^*])(\*([^*\s][^*]*[^*\s]|[^*\s])\*)$/, schema2.marks.em),
      markInputRule(/(`([^`]+)`)$/, schema2.marks.code)
    ];
    return inputRules({ rules });
  }

  // src/keymap.js
  function tabCommand(schema2, direction, listCommand) {
    return (state, dispatch) => {
      if (inList(state, schema2)) return listCommand(state, dispatch);
      if (isInTable(state)) return goToNextCell(direction)(state, dispatch);
      return false;
    };
  }
  function buildKeymap(schema2, commands, noMargins) {
    const takeKey = (command) => (state, dispatch, view) => command(state, dispatch, view) || !!(noMargins && noMargins());
    const keys2 = {
      "Mod-z": undo,
      "Shift-Mod-z": redo,
      "Mod-y": redo,
      "Mod-b": toggleMark(schema2.marks.strong),
      "Mod-i": toggleMark(schema2.marks.em),
      "Mod-u": toggleMark(schema2.marks.underline),
      "Mod-`": toggleMark(schema2.marks.code),
      "Mod-k": commands.editLink,
      Enter: chainCommands(
        commands.editImage,
        leaveSummary(schema2),
        exitCodeOnBlankLine(schema2),
        splitListItem(schema2.nodes.list_item)
      ),
      "Mod-[": takeKey(outdent(schema2, noMargins)),
      "Mod-]": takeKey(indent(schema2, noMargins)),
      // Tab nests a list item and otherwise moves between table cells --
      // whichever the cursor is nearer to, so moving off the last cell of a
      // table never falls through to the list around it.
      Tab: tabCommand(schema2, 1, sinkListItem(schema2.nodes.list_item)),
      "Shift-Tab": tabCommand(schema2, -1, liftListItem(schema2.nodes.list_item)),
      // Leave a code/html block downward
      "Mod-Enter": exitCode,
      "Shift-Enter": chainCommands(exitCode, (state, dispatch) => {
        if (dispatch)
          dispatch(
            state.tr.replaceSelectionWith(schema2.nodes.hard_break.create()).scrollIntoView()
          );
        return true;
      })
    };
    const backward = chainCommands(backspaceInDetails(schema2), backspaceAfterDetails(schema2));
    const forward = chainCommands(deleteInSummary(schema2), deleteAtDetailsEnd(schema2));
    Object.keys(baseKeymap).forEach((key2) => {
      if (/Backspace$|^Ctrl-h$/.test(key2)) keys2[key2] = backward;
      else if (/Delete$|^(Alt|Ctrl)-d$/.test(key2)) keys2[key2] = forward;
    });
    keys2.Backspace = chainCommands(undoInputRule, unjoinCut(schema2), backward);
    return [keymap(keys2), keymap(baseKeymap)];
  }

  // src/linkstep.js
  function isAnchor(mark) {
    return (mark.type.name == "html_mark" || mark.type.name == "html_mark_inner") && mark.attrs.tag == "a";
  }
  function hasAnchor(node) {
    if (node.marks.some(isAnchor)) return true;
    if (node.type.name != "html_inline") return false;
    const template = document.createElement("template");
    template.innerHTML = node.attrs.html;
    return !!template.content.querySelector("a");
  }
  function addEdit(edits, from2, to, before, after) {
    const same = (a, b) => a === b || !!a && !!b && a.eq(b);
    const last = edits[edits.length - 1];
    if (last && last.to === from2 && same(last.before, before) && same(last.after, after))
      last.to = to;
    else edits.push({ from: from2, to, before, after });
  }
  function changesTo(node, pos, edits, first) {
    const type = (edits[first].before || edits[first].after).type;
    const mark = type.isInSet(node.marks) || null;
    const end = pos + node.nodeSize;
    if (!mark && hasAnchor(node)) return [];
    const changes = [];
    for (let i2 = first; i2 < edits.length && edits[i2].from < end; i2++) {
      const { from: from2, to, before, after } = edits[i2];
      if (before ? mark && before.eq(mark) : !mark) {
        changes.push({ from: Math.max(from2, pos), to: Math.min(to, end), before, after });
      }
    }
    return changes;
  }
  function remark(node, pos, changes) {
    if (!changes.length) return [node];
    const end = pos + node.nodeSize;
    const parts = [];
    let done = pos;
    changes.forEach(({ from: from2, to, before, after }) => {
      if (done < from2) parts.push(node.cut(done - pos, from2 - pos));
      const part = from2 == pos && to == end ? node : node.cut(from2 - pos, to - pos);
      const marks2 = after ? after.addToSet(node.marks) : before.removeFromSet(node.marks);
      parts.push(part.mark(marks2));
      done = to;
    });
    if (done < end) parts.push(node.cut(done - pos, end - pos));
    return parts;
  }
  function walkChanges(doc3, edits, visit2) {
    if (!edits.length) return doc3;
    const type = (edits[0].before || edits[0].after).type;
    let next = 0;
    const rebuild = (parent, start) => {
      const marks2 = parent.inlineContent && parent.type.allowsMarkType(type);
      const children = [];
      let changed = false;
      let pos = start;
      for (let i2 = 0; i2 < parent.childCount; i2++) {
        const child = parent.child(i2);
        const end = pos + child.nodeSize;
        while (next < edits.length && edits[next].to <= pos) next++;
        let parts = [child];
        if (next < edits.length && edits[next].from < end) {
          if (!child.isInline) parts = [rebuild(child, pos + 1)];
          else if (marks2) {
            const changes = changesTo(child, pos, edits, next);
            parts = visit2(child, pos, changes);
          }
        }
        if (parts.length > 1 || parts[0] !== child) changed = true;
        for (const part of parts) children.push(part);
        pos = end;
      }
      return changed ? parent.copy(Fragment.fromArray(children)) : parent;
    };
    return rebuild(doc3, 0);
  }
  var LinkMarksStep = class _LinkMarksStep extends Step {
    // edits: { from, to, before, after } in document order and not overlapping,
    // where before and after are link marks, or null for no link. Content in
    // the range whose link is before gets after instead.
    constructor(edits) {
      super();
      this.edits = edits;
    }
    apply(doc3) {
      const { edits } = this;
      if (edits.length && edits[edits.length - 1].to > doc3.content.size)
        return StepResult.fail("Link change beyond the end of the document");
      return StepResult.ok(walkChanges(doc3, edits, remark));
    }
    // doc is the document before this step. The inverse takes in only what the
    // step changes there, so that content it passed over is passed over again.
    invert(doc3) {
      const inverse = [];
      walkChanges(doc3, this.edits, (node, pos, changes) => {
        changes.forEach(({ from: from2, to, before, after }) => {
          addEdit(inverse, from2, to, after, before);
        });
        return [node];
      });
      return new _LinkMarksStep(inverse);
    }
    // Like the stock mark steps, include insertions inside the range and
    // exclude insertions just outside it.
    map(mapping) {
      const edits = [];
      for (const edit of this.edits) {
        const from2 = mapping.map(edit.from, 1);
        const to = mapping.map(edit.to, -1);
        if (from2 < to) edits.push(__spreadProps(__spreadValues({}, edit), { from: from2, to }));
      }
      return edits.length ? new _LinkMarksStep(edits) : null;
    }
    toJSON() {
      return {
        stepType: "dwLinkMarks",
        edits: this.edits.map(
          (edit) => Object.assign({}, edit, {
            before: edit.before && edit.before.toJSON(),
            after: edit.after && edit.after.toJSON()
          })
        )
      };
    }
    static fromJSON(schema2, json) {
      const mark = (value) => value ? schema2.markFromJSON(value) : null;
      const isRange = (r) => typeof r.from == "number" && typeof r.to == "number";
      if (!Array.isArray(json.edits) || !json.edits.every((e) => isRange(e) && (e.before || e.after)))
        throw new RangeError("Invalid input for LinkMarksStep.fromJSON");
      return new _LinkMarksStep(
        json.edits.map((e) => __spreadProps(__spreadValues({}, e), { before: mark(e.before), after: mark(e.after) }))
      );
    }
  };
  Step.jsonID("dwLinkMarks", LinkMarksStep);

  // src/link.js
  function shareElement(a, b, mark) {
    const through = (node) => {
      const at = node.marks.findIndex((m) => m.eq(mark));
      return at < 0 ? null : node.marks.slice(0, at + 1);
    };
    const first = through(a);
    const second = through(b);
    return !!first && !!second && Mark.sameSet(first, second);
  }
  function elementBounds(doc3, pos, mark) {
    const $pos = doc3.resolve(pos);
    const parent = $pos.parent;
    let first = $pos.index();
    let last = first;
    while (first > 0 && shareElement(parent.child(first - 1), parent.child(first), mark)) first--;
    while (last + 1 < parent.childCount && shareElement(parent.child(last), parent.child(last + 1), mark))
      last++;
    let from2 = $pos.start();
    for (let i2 = 0; i2 < first; i2++) from2 += parent.child(i2).nodeSize;
    let to = from2;
    for (let i2 = first; i2 <= last; i2++) to += parent.child(i2).nodeSize;
    return { from: from2, to };
  }
  function wholeLink(doc3, pos, mark) {
    const { from: from2, to } = elementBounds(doc3, pos, mark);
    return { href: mark.attrs.href, spans: [{ from: from2, to, mark }] };
  }
  function orderedRanges(selection) {
    return selection.ranges.slice().sort((a, b) => a.$from.pos - b.$from.pos);
  }
  function cutAtRanges(block, start, ranges, next) {
    const pieces = [];
    let pos = start;
    for (let i2 = 0; i2 < block.childCount; i2++) {
      const node = block.child(i2);
      const end = pos + node.nodeSize;
      let done = pos;
      while (next < ranges.length && ranges[next].from < end) {
        const from2 = Math.max(ranges[next].from, done);
        const to = Math.min(ranges[next].to, end);
        if (from2 < to) {
          if (done < from2) pieces.push({ from: done, to: from2, node, selected: false });
          pieces.push({ from: from2, to, node, selected: true });
          done = to;
        }
        if (ranges[next].to > end) break;
        next++;
      }
      if (done < end) pieces.push({ from: done, to: end, node, selected: false });
      pos = end;
    }
    return pieces;
  }
  function eachTextblock(doc3, type, ranges, visit2) {
    let next = 0;
    const walk2 = (parent, start) => {
      let pos = start;
      for (let i2 = 0; i2 < parent.childCount && next < ranges.length; i2++) {
        const child = parent.child(i2);
        const end = pos + child.nodeSize;
        while (next < ranges.length && ranges[next].to <= pos) next++;
        if (next < ranges.length && ranges[next].from < end) {
          if (!child.inlineContent) walk2(child, pos + 1);
          else if (child.type.allowsMarkType(type))
            visit2(cutAtRanges(child, pos + 1, ranges, next));
        }
        pos = end;
      }
    };
    walk2(doc3, 0);
  }
  function linkSpans(doc3, type, ranges) {
    const spans = [];
    eachTextblock(
      doc3,
      type,
      ranges,
      (pieces) => pieces.forEach(({ from: from2, to, node, selected }) => {
        if (!selected) return;
        const mark = type.isInSet(node.marks) || null;
        const last = spans[spans.length - 1];
        if (last && last.to === from2 && (mark ? shareElement(last.node, node, mark) : !last.mark)) {
          last.to = to;
          last.node = node;
        } else {
          spans.push({ from: from2, to, mark, node });
        }
      })
    );
    return spans;
  }
  function selectedLinks(state) {
    const type = state.schema.marks.link;
    const { doc: doc3, selection } = state;
    if (selection.empty) {
      const { nodeBefore, nodeAfter } = selection.$from;
      const mark2 = nodeAfter && type.isInSet(nodeAfter.marks);
      return mark2 && nodeBefore && shareElement(nodeBefore, nodeAfter, mark2) ? wholeLink(doc3, selection.from, mark2) : null;
    }
    const ranges = orderedRanges(selection).map(({ $from, $to }) => ({
      from: $from.pos,
      to: $to.pos
    }));
    const spans = linkSpans(doc3, type, ranges);
    if (!spans.some((span) => span.mark)) return null;
    const { from: from2, mark } = spans[0];
    if (mark && selection.ranges.length == 1) {
      const whole = wholeLink(doc3, from2, mark);
      const [bounds] = whole.spans;
      if (selection.from >= bounds.from && selection.to <= bounds.to) return whole;
    }
    return { href: "", spans };
  }
  function insertLink(state, href) {
    const mark = state.schema.marks.link.create({ href, identity: newLinkIdentity() });
    const node = state.schema.text(href, [mark]);
    const { from: from2, $from } = state.selection;
    const { nodeBefore, nodeAfter } = $from;
    let after = 0;
    if (nodeBefore && nodeAfter) {
      nodeAfter.marks.forEach((mark2) => {
        if (isAnchor(mark2) && shareElement(nodeBefore, nodeAfter, mark2))
          after = Math.max(after, elementBounds(state.doc, from2, mark2).to);
      });
    }
    if (!after) return state.tr.replaceSelectionWith(node, false);
    const tr = state.tr.insert(after, node);
    tr.setSelection(TextSelection.create(tr.doc, after + node.nodeSize));
    return tr.scrollIntoView();
  }
  function splitOff(mark) {
    const extra = Object.assign({}, mark.attrs.extra);
    delete extra.id;
    delete extra.name;
    return mark.type.create(
      Object.assign({}, mark.attrs, {
        extra: Object.keys(extra).length ? extra : null,
        identity: newLinkIdentity()
      })
    );
  }
  function changeOne(pieces, mark, attrs, edit) {
    if (attrs === false) {
      pieces.forEach(({ from: from2, to, selected }) => selected && edit(from2, to, mark, null));
      return;
    }
    const changed = mark.type.create(Object.assign({}, mark.attrs, attrs));
    if (changed.eq(mark) || !pieces.some((piece) => piece.selected)) return;
    const parts = [];
    pieces.forEach(({ from: from2, to, node, selected }) => {
      const next = selected && !hasAnchor(node) ? changed : mark;
      const last = parts[parts.length - 1];
      if (last && last.mark === next) last.to = to;
      else parts.push({ from: from2, to, mark: next });
    });
    parts.forEach((part, i2) => {
      const after = i2 ? splitOff(part.mark) : part.mark;
      if (after !== mark) edit(part.from, part.to, mark, after);
    });
  }
  function planLinks(doc3, type, ranges, attrs) {
    const edits = [];
    const edit = (from2, to, before, after) => addEdit(edits, from2, to, before, after);
    const probe = type.create({ href: "" });
    eachTextblock(doc3, type, ranges, (pieces) => {
      let link = [];
      let added = null;
      const endLink = () => {
        if (link.length) changeOne(link, type.isInSet(link[0].node.marks), attrs, edit);
        link = [];
      };
      pieces.forEach((piece) => {
        const { from: from2, to, node, selected } = piece;
        const mark = type.isInSet(node.marks);
        if (mark) {
          if (link.length && !shareElement(link[link.length - 1].node, node, mark)) endLink();
          link.push(piece);
          return;
        }
        endLink();
        if (attrs === false || !selected || hasAnchor(node)) return;
        const marks2 = probe.addToSet(node.marks);
        const outer = marks2.slice(0, marks2.indexOf(probe));
        if (!added || added.to !== from2 || !Mark.sameSet(added.outer, outer))
          added = {
            outer,
            mark: type.create(Object.assign({}, attrs, { identity: newLinkIdentity() }))
          };
        added.to = to;
        edit(from2, to, null, added.mark);
      });
      endLink();
    });
    return edits;
  }
  function applyLinks(state, ranges, attrs) {
    const edits = planLinks(state.doc, state.schema.marks.link, ranges, attrs);
    return edits.length ? state.tr.step(new LinkMarksStep(edits)) : state.tr;
  }
  function changeLinks(state, links, href) {
    return applyLinks(state, links.spans, href === false ? false : { href });
  }
  function linkSelection(state, href) {
    const unlink = !!selectedLinks(state);
    const ranges = orderedRanges(state.selection).map(({ $from, $to }) => {
      let from2 = $from.pos;
      let to = $to.pos;
      const start = $from.nodeAfter;
      const end = $to.nodeBefore;
      const before = start && start.isText ? /^\s*/.exec(start.text)[0].length : 0;
      const after = end && end.isText ? /\s*$/.exec(end.text)[0].length : 0;
      if (!unlink && from2 + before < to) {
        from2 += before;
        to -= after;
      }
      return { from: from2, to };
    });
    return applyLinks(state, ranges, unlink ? false : { href }).scrollIntoView();
  }
  function linkNode(state, pos, attrs) {
    const node = state.doc.nodeAt(pos);
    const mark = state.schema.marks.link.isInSet(node.marks);
    const spans = mark ? wholeLink(state.doc, pos, mark).spans : [{ from: pos, to: pos + node.nodeSize }];
    return applyLinks(state, spans, attrs);
  }

  // src/image.js
  var PIXELS = /^0*[1-9]\d*$/;
  var LAYOUT = ["align", "hspace", "vspace"];
  var SIZE_PROPS = ["width", "height", "max-width"];
  function stylePixels(value) {
    const m = /^(\d*\.?\d+)px$/.exec(value || "");
    return m && Math.round(Number(m[1])) || null;
  }
  function sizeFromStyle(img) {
    const style = {};
    appliedStyle(img.getAttribute("style")).forEach(([prop, value]) => style[prop] = value);
    let width = stylePixels(style.width);
    let height = stylePixels(style.height);
    const max = stylePixels(style["max-width"]);
    if (!width && !height && !max) return false;
    const pair = img.hasAttribute("width") && img.hasAttribute("height");
    if (!pair || !width && !height) {
      if (!width && style.width != "auto") width = img.getAttribute("width");
      if (!height && style.height != "auto") height = img.getAttribute("height");
    }
    if (max && (width === null ? !height : !(Number(width) <= max))) {
      width = max;
      height = null;
    }
    [
      ["width", width],
      ["height", height]
    ].forEach(([name, value]) => {
      if (value === null) img.removeAttribute(name);
      else img.setAttribute(name, value);
    });
    const decls = parseStyle(img.getAttribute("style"));
    if (decls) {
      const rest = decls.filter(
        ([prop]) => !SIZE_PROPS.includes(prop) || prop == "max-width" && !max
      );
      if (max && /%$/.test(style.width)) rest.push(["max-width", style.width]);
      if (rest.length) img.setAttribute("style", formatStyle(rest));
      else img.removeAttribute("style");
    }
    return true;
  }
  function sizePastedImages(html) {
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const sized = Array.from(tpl.content.querySelectorAll("img[style]")).filter(sizeFromStyle);
    return sized.length ? tpl.innerHTML : html;
  }
  function fieldValue(value) {
    return String(value == null ? "" : value).replace(/[\r\n]/g, "").trim();
  }
  function linkAttrs(href, target, link) {
    const extra = Object.assign({}, link && link.attrs.extra);
    if (target) extra.target = target;
    else delete extra.target;
    return { href, extra: Object.keys(extra).length ? extra : null };
  }
  function newImage(schema2, values) {
    const extra = {};
    LAYOUT.forEach((name) => {
      if (values[name]) extra[name] = values[name];
    });
    const marks2 = values.href ? [
      schema2.marks.link.create(
        Object.assign(linkAttrs(values.href, values.target), {
          identity: newLinkIdentity()
        })
      )
    ] : null;
    return schema2.nodes.image.create(
      {
        src: values.src,
        alt: values.alt || "",
        width: values.width || null,
        height: values.height || null,
        extra: Object.keys(extra).length ? extra : null
      },
      null,
      marks2
    );
  }
  function imageSelected(state) {
    const { selection } = state;
    return selection instanceof NodeSelection && selection.node.type == state.schema.nodes.image;
  }
  function imageEdit(view) {
    const pos = view.state.selection.from;
    const node = view.state.selection.node;
    const values = {};
    ["src", "alt", "width", "height"].forEach((name) => {
      values[name] = fieldValue(node.attrs[name]);
    });
    LAYOUT.forEach((name) => {
      values[name] = fieldValue(node.attrs.extra && node.attrs.extra[name]);
    });
    const link = view.state.schema.marks.link.isInSet(node.marks);
    values.href = fieldValue(link && link.attrs.href);
    values.target = fieldValue(link && link.attrs.extra && link.attrs.extra.target);
    return {
      values,
      apply(entered) {
        if (view.isDestroyed || view.state.doc.nodeAt(pos) !== node) return false;
        const attrs = Object.assign({}, node.attrs);
        let changed = false;
        ["src", "alt", "width", "height"].concat(LAYOUT).forEach((name) => {
          if (entered[name] === void 0) return;
          const value = fieldValue(entered[name]);
          if (value === values[name]) return;
          changed = true;
          if (!LAYOUT.includes(name)) {
            attrs[name] = value || (name == "width" || name == "height" ? null : "");
            return;
          }
          const extra = Object.assign({}, attrs.extra);
          if (value) extra[name] = value;
          else delete extra[name];
          attrs.extra = Object.keys(extra).length ? extra : null;
        });
        let tr = view.state.tr;
        if (entered.href !== void 0) {
          const href = fieldValue(entered.href);
          const target = fieldValue(entered.target);
          const relinked = href !== values.href;
          if (relinked || href && target !== values.target) {
            const to = relinked ? href : link.attrs.href;
            tr = linkNode(view.state, pos, href ? linkAttrs(to, target, link) : false);
          }
        }
        if (changed) tr.setNodeMarkup(pos, null, attrs);
        if (tr.docChanged) {
          tr.setSelection(NodeSelection.create(tr.doc, pos));
          view.dispatch(tr.scrollIntoView());
        }
        view.focus();
        return true;
      }
    };
  }
  function proportionalSize(value, original, other) {
    if (typeof BigInt == "function") {
      const divisor = BigInt(original);
      const pixels2 = (BigInt(value) * BigInt(other) + divisor / BigInt(2)) / divisor;
      return String(pixels2 || 1);
    }
    const product = Number(value) * Number(other);
    if (![product, Number(original)].every(Number.isSafeInteger)) return "";
    return String(Math.max(1, Math.round(product / Number(original))));
  }
  function imageSizeFields(width, height, invalidMessage) {
    const fields = [width, height];
    let start = ["", ""];
    let typed = [false, false];
    function validate() {
      fields.forEach((field, i2) => {
        const value = field.value.trim();
        const valid = !value || value == start[i2] || PIXELS.test(value);
        field.setCustomValidity(valid ? "" : invalidMessage);
      });
    }
    fields.forEach((field, i2) => {
      field.addEventListener("input", () => {
        const other = 1 - i2;
        typed[i2] = true;
        if (!typed[other] && start.every((value) => PIXELS.test(value))) {
          const value = field.value.trim();
          fields[other].value = PIXELS.test(value) ? proportionalSize(value, start[i2], start[other]) : start[other];
        }
        if (fields.every((f, n) => f.value == start[n])) typed = [false, false];
        validate();
      });
    });
    return {
      reset(widthValue, heightValue) {
        start = [fieldValue(widthValue), fieldValue(heightValue)];
        typed = [false, false];
        fields.forEach((field, i2) => field.value = start[i2]);
        validate();
      }
    };
  }

  // src/dialogs.js
  var dialogCount = 0;
  function buildDialog(title, fields, strings, setup, removeLabel) {
    const dialog = document.createElement("dialog");
    dialog.className = "dw-editor-dialog";
    const form = document.createElement("form");
    form.method = "dialog";
    const heading = document.createElement("h3");
    heading.id = "dw-editor-dialog-title-" + ++dialogCount;
    heading.textContent = title;
    dialog.setAttribute("aria-labelledby", heading.id);
    form.appendChild(heading);
    const inputs = {};
    fields.forEach((field) => {
      const label = document.createElement("label");
      label.textContent = field.label;
      const input = document.createElement(field.multiline ? "textarea" : "input");
      if (field.multiline) input.rows = 5;
      else input.type = field.type || "text";
      if (field.min != null) input.min = field.min;
      if (field.max != null) input.max = field.max;
      if (field.inputMode) input.setAttribute("inputmode", field.inputMode);
      input.name = field.name;
      input.value = field.value || "";
      if (field.placeholder) input.placeholder = field.placeholder;
      if (field.required) input.required = true;
      label.appendChild(input);
      form.appendChild(label);
      inputs[field.name] = input;
      if (field.note) {
        const note = document.createElement("small");
        note.id = heading.id + "-" + field.name + "-note";
        note.textContent = field.note;
        form.appendChild(note);
        field.noteFor.forEach(
          (name) => inputs[name].setAttribute("aria-describedby", note.id)
        );
      }
    });
    if (setup) setup(inputs);
    const buttons = document.createElement("div");
    buttons.className = "dw-editor-dialog-buttons";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = strings.cancel;
    cancel.addEventListener("click", () => {
      dialog.returnValue = "";
      dialog.close();
    });
    const ok = document.createElement("button");
    ok.type = "submit";
    ok.value = "ok";
    ok.className = "dw-editor-dialog-ok";
    ok.textContent = strings.ok;
    if (removeLabel) {
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "dw-editor-dialog-remove";
      remove.textContent = removeLabel;
      remove.addEventListener("click", () => {
        dialog.returnValue = "remove";
        dialog.close();
      });
      buttons.appendChild(remove);
    }
    buttons.appendChild(cancel);
    buttons.appendChild(ok);
    form.appendChild(buttons);
    dialog.appendChild(form);
    document.body.appendChild(dialog);
    if (typeof dialog.showModal != "function") {
      const backdrop = document.createElement("div");
      backdrop.className = "dw-editor-dialog-backdrop";
      dialog.classList.add("dw-editor-dialog-fallback");
      dialog.setAttribute("role", "dialog");
      dialog.setAttribute("aria-modal", "true");
      dialog.returnValue = "";
      const onKey = (e) => {
        if (e.key != "Escape" && e.key != "Esc") return;
        e.preventDefault();
        e.stopPropagation();
        dialog.returnValue = "";
        dialog.close();
      };
      const onFocus = (e) => {
        if (dialog.contains(e.target)) return;
        e.stopPropagation();
        const field = dialog.querySelector("input, textarea");
        if (field) field.focus();
      };
      const keepFocus = (e) => e.preventDefault();
      let returnTo = null;
      dialog.close = () => {
        if (!dialog.parentNode) return;
        document.removeEventListener("keydown", onKey, true);
        document.removeEventListener("focusin", onFocus, true);
        backdrop.remove();
        dialog.dispatchEvent(new dialog.ownerDocument.defaultView.Event("close"));
        if (returnTo && document.contains(returnTo)) returnTo.focus();
      };
      dialog.showModal = () => {
        returnTo = document.activeElement;
        dialog.setAttribute("open", "");
        document.body.insertBefore(backdrop, dialog);
        document.addEventListener("keydown", onKey, true);
        document.addEventListener("focusin", onFocus, true);
      };
      backdrop.addEventListener("mousedown", keepFocus);
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        dialog.returnValue = "ok";
        dialog.close();
      });
    }
    return new Promise((resolve) => {
      dialog.addEventListener("close", () => {
        const values = {};
        Object.keys(inputs).forEach((name) => {
          values[name] = inputs[name].value.trim();
        });
        dialog.remove();
        if (dialog.returnValue == "remove") resolve({ remove: true });
        else resolve(dialog.returnValue == "ok" ? values : null);
      });
      dialog.showModal();
      const first = fields.find((f) => !f.value) || fields[0];
      const focus2 = () => first && inputs[first.name].focus();
      focus2();
      if (dialog.classList.contains("dw-editor-dialog-fallback")) setTimeout(focus2, 0);
    });
  }
  function linkDialog(strings, current) {
    let input, shown;
    return buildDialog(
      current ? strings.linkEditTitle : strings.linkTitle,
      [{ name: "href", label: strings.linkUrl, value: current && current.href, required: true }],
      strings,
      (inputs) => {
        input = inputs.href;
        shown = input.value;
      },
      current && strings.linkRemove
    ).then((values) => {
      if (!values) return null;
      if (values.remove) return false;
      return input.value === shown ? null : values.href;
    });
  }
  function imageDialog(strings, current) {
    const values = current || {};
    return buildDialog(
      current ? strings.imageEditTitle : strings.imageTitle,
      [
        { name: "src", label: strings.imageUrl, value: values.src, required: true },
        { name: "alt", label: strings.imageAlt, value: values.alt },
        { name: "width", label: strings.imageWidth, value: values.width, inputMode: "numeric" },
        {
          name: "height",
          label: strings.imageHeight,
          value: values.height,
          inputMode: "numeric",
          note: strings.imageSizeHint,
          noteFor: ["width", "height"]
        }
      ],
      strings,
      (inputs) => imageSizeFields(inputs.width, inputs.height, strings.imageSizeInvalid).reset(
        values.width,
        values.height
      )
    );
  }
  function userDialog(strings) {
    return buildDialog(
      strings.userTitle,
      [
        { name: "name", label: strings.userName, required: true },
        { name: "site", label: strings.userSite, placeholder: strings.userSiteHint }
      ],
      strings
    );
  }
  function textDialog(title, strings, value) {
    return buildDialog(title, [{ name: "text", label: title, value }], strings).then(
      (values) => values ? values.text : null
    );
  }
  function embedDialog(strings) {
    return buildDialog(
      strings.embedTitle,
      [{ name: "code", label: strings.embedCode, required: true, multiline: true }],
      strings
    ).then((values) => values && values.code);
  }
  function tableDialog(strings) {
    return buildDialog(
      strings.tableTitle,
      [
        { name: "rows", label: strings.tableRows, value: "3", type: "number", min: 1, max: 50 },
        { name: "cols", label: strings.tableCols, value: "3", type: "number", min: 1, max: 20 }
      ],
      strings
    ).then((values) => {
      if (!values) return null;
      const rows = Math.min(50, Math.max(1, parseInt(values.rows, 10) || 0));
      const cols = Math.min(20, Math.max(1, parseInt(values.cols, 10) || 0));
      return { rows, cols };
    });
  }

  // src/pastefilter.js
  var DROPPED_TAGS = /* @__PURE__ */ new Set([
    "poll",
    "lj-poll",
    "iframe",
    "object",
    "embed",
    "script",
    "style",
    "noscript",
    "title",
    "head",
    "template"
  ]);
  var UNWRAPPED_TAGS = /* @__PURE__ */ new Set(["site-embed", "lj-embed"]);
  var BLOCK_ALIASES = /* @__PURE__ */ new Set([
    "article",
    "aside",
    "dialog",
    "fieldset",
    "figcaption",
    "figure",
    "footer",
    "header",
    "hgroup",
    "main",
    "nav",
    "section"
  ]);
  var ALWAYS_KEPT = /* @__PURE__ */ new Set(["user", "dw-user", "dw-html-block", "dw-raw-inline"]);
  var TABLE_TAGS = /* @__PURE__ */ new Set([
    "table",
    "caption",
    "colgroup",
    "col",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "td",
    "th"
  ]);
  var TABLE_NODES = /* @__PURE__ */ new Set(["table", "table_row", "table_cell", "table_header"]);
  var POLL_PLACEHOLDER = /^(?:lj-)?poll-\d+$/;
  function isCommentProfile(profile) {
    return profile == "comment" || profile == "anon";
  }
  function allows(settings, tag) {
    if (settings.profile == "anon" && (TABLE_TAGS.has(tag) || tag == "font")) return false;
    return ALWAYS_KEPT.has(tag) || !settings.allowedTags || settings.allowedTags.has(tag);
  }
  function unwrap(el) {
    el.replaceWith(...el.childNodes);
  }
  function flattenTables(root) {
    const found2 = !!root.querySelector(Array.from(TABLE_TAGS).join(","));
    Array.from(root.querySelectorAll("table")).reverse().forEach((table) => {
      const out = table.ownerDocument.createDocumentFragment();
      Array.from(table.children).filter((el) => el.localName == "caption").forEach((caption) => out.appendChild(asBlocks(caption)));
      Array.from(table.rows).forEach(
        (row) => Array.from(row.cells).forEach((cell) => out.appendChild(asBlocks(cell)))
      );
      table.replaceWith(out);
    });
    Array.from(root.querySelectorAll(Array.from(TABLE_TAGS).join(","))).reverse().forEach((el) => {
      const tag = el.localName;
      if (tag == "td" || tag == "th" || tag == "caption") el.replaceWith(asBlocks(el));
      else unwrap(el);
    });
    return found2;
  }
  function dropSliceContext(root, settings) {
    root.querySelectorAll("[data-pm-slice]").forEach((el) => {
      const m = /^\d+ \d+(?: (-\d+))? (.*)/.exec(el.getAttribute("data-pm-slice") || "");
      if (!m) return;
      let context = [];
      try {
        context = JSON.parse(m[2]);
      } catch (e) {
      }
      if (!Array.isArray(context)) return el.removeAttribute("data-pm-slice");
      const rebuilds = context.some(
        (name) => name == "cut" || settings.profile == "anon" && TABLE_NODES.has(name)
      );
      if (rebuilds || settings.profile == "anon" && m[1]) el.removeAttribute("data-pm-slice");
    });
  }
  function closeUserTags(root, mark) {
    Array.from(root.querySelectorAll("user, lj")).reverse().forEach((el) => {
      const user = el.ownerDocument.createElement("dw-user");
      user.setAttribute(mark, el.localName);
      Array.from(el.attributes).forEach(
        (a) => user.setAttributeNode(el.removeAttributeNode(a))
      );
      el.replaceWith(user, ...el.childNodes);
    });
  }
  function parseSource(html) {
    const source = String(html);
    const tpl = document.createElement("template");
    tpl.innerHTML = source;
    closeUserTags(tpl.content, chooseMark(source));
    return tpl;
  }
  function applyPolicy(root, settings) {
    let changed = false;
    Array.from(root.querySelectorAll("*")).reverse().forEach((el) => {
      const tag = el.localName;
      const dropped = DROPPED_TAGS.has(tag);
      const cut = tag == "cut" || tag == "lj-cut";
      const wrapper = cut || UNWRAPPED_TAGS.has(tag) || POLL_PLACEHOLDER.test(tag);
      const table = settings.profile == "anon" && TABLE_TAGS.has(tag);
      if (!dropped && !wrapper && (table || allows(settings, tag))) return;
      changed = true;
      if (dropped) return el.remove();
      if (!wrapper && BLOCK_ALIASES.has(tag)) {
        const div = el.ownerDocument.createElement("div");
        const slice2 = el.getAttribute("data-pm-slice");
        if (slice2) div.setAttribute("data-pm-slice", slice2);
        while (el.firstChild) div.appendChild(el.firstChild);
        return el.replaceWith(div);
      }
      unwrap(el);
    });
    if (settings.profile == "anon" && flattenTables(root)) changed = true;
    return changed;
  }
  function filterPastedHTML(html, settings) {
    const tpl = parseSource(html);
    dropSliceContext(tpl.content, settings);
    const removed = applyPolicy(tpl.content, settings);
    return { html: tpl.innerHTML, removed };
  }
  function filterSource(html, settings) {
    const tpl = parseSource(html);
    return applyPolicy(tpl.content, settings) ? restoreUserTags(tpl.innerHTML) : null;
  }
  function hasContent2(slice2) {
    let found2 = false;
    slice2.content.descendants((node) => {
      if (node.isLeaf) found2 = true;
      return !found2;
    });
    return found2;
  }
  function inlineContent(doc3) {
    const out = [];
    doc3.descendants((node) => {
      if (!node.isTextblock) return true;
      if (out.length) out.push(doc3.type.schema.nodes.hard_break.create());
      node.content.forEach((child) => out.push(child));
      return false;
    });
    return out;
  }
  function nodesOf(fragment) {
    const nodes2 = [];
    fragment.forEach((node) => nodes2.push(node));
    return nodes2;
  }
  function filterFragment(fragment, openStart, openEnd, settings, reimported) {
    const nodes2 = [];
    let start = 0;
    let end = 0;
    let changed = false;
    fragment.forEach((child, offset, index) => {
      const first = index == 0;
      const last = index == fragment.childCount - 1;
      const result = filterNode(
        child,
        first ? openStart : 0,
        last ? openEnd : 0,
        settings,
        reimported
      );
      if (first) start = result.openStart;
      if (last) end = result.openEnd;
      if (result.changed) changed = true;
      nodes2.push(...result.nodes);
    });
    return {
      content: changed ? Fragment.from(nodes2) : fragment,
      openStart: start,
      openEnd: end,
      changed
    };
  }
  function filterNode(node, openStart, openEnd, settings, reimported) {
    const schema2 = node.type.schema;
    const name = node.type.name;
    const marks2 = node.marks.filter(
      (mark) => mark.type != schema2.marks.html_mark && mark.type != schema2.marks.html_mark_inner || allows(settings, mark.attrs.tag)
    );
    const marksChanged = marks2.length != node.marks.length;
    const result = (nodes2, start, end, changed) => ({
      nodes: nodes2,
      openStart: start,
      openEnd: end,
      changed
    });
    if (node.isText)
      return result([marksChanged ? node.mark(marks2) : node], 0, 0, marksChanged);
    if (!reimported && (name == "html_block" || name == "html_inline")) {
      const html = name == "html_block" ? node.textContent : node.attrs.html;
      const source = filterSource(html, settings);
      if (source != null) {
        if (!source.trim()) return result([], 0, 0, true);
        const doc3 = importHTML(schema2, source);
        if (name == "html_inline") return result(inlineContent(doc3), 0, 0, true);
        const nodes2 = nodesOf(filterFragment(doc3.content, 0, 0, settings, true).content);
        return result(
          nodes2,
          openStart && nodes2[0].isTextblock ? 1 : 0,
          openEnd && nodes2[nodes2.length - 1].isTextblock ? 1 : 0,
          true
        );
      }
    }
    const inner = filterFragment(
      node.content,
      Math.max(0, openStart - 1),
      Math.max(0, openEnd - 1),
      settings,
      reimported
    );
    const unwrapped = name == "cut" || settings.profile == "anon" && TABLE_NODES.has(name) || name == "html_container" && !allows(settings, node.attrs.tag);
    if (unwrapped)
      return result(
        nodesOf(inner.content),
        openStart ? inner.openStart : 0,
        openEnd ? inner.openEnd : 0,
        true
      );
    let copy2 = node;
    if (name == "html_textblock" && !allows(settings, node.attrs.tag))
      copy2 = schema2.nodes.paragraph.create(null, inner.content, marks2);
    else {
      if (inner.changed) {
        copy2 = !inner.content.size && !node.type.validContent(inner.content) ? node.type.createAndFill(node.attrs, null, node.marks) : node.copy(inner.content);
      }
      if (marksChanged) copy2 = copy2.mark(marks2);
    }
    return result(
      [copy2],
      inner.changed && openStart ? 1 + inner.openStart : openStart,
      inner.changed && openEnd ? 1 + inner.openEnd : openEnd,
      copy2 !== node
    );
  }
  function filterSlice(slice2, settings) {
    const result = filterFragment(slice2.content, slice2.openStart, slice2.openEnd, settings, false);
    return result.changed ? new Slice(result.content, result.openStart, result.openEnd) : slice2;
  }

  // src/paste.js
  function rawBlockTransaction(state, html) {
    const type = state.schema.nodes.html_block;
    const node = type.create(null, html ? state.schema.text(html) : null);
    const $from = state.selection.$from;
    for (let d = $from.depth; d > 0; d--) {
      const block = $from.node(d);
      const parent = $from.node(d - 1);
      const index = $from.index(d - 1);
      if (block.type.name == "paragraph" && block.content.size == 0) {
        if (parent.canReplaceWith(index, index + 1, type))
          return state.tr.replaceWith($from.before(d), $from.after(d), node);
      } else if (parent.canReplaceWith(index + 1, index + 1, type)) {
        return state.tr.insert($from.after(d), node);
      }
    }
    return state.tr.insert($from.depth ? $from.after(1) : $from.pos, node);
  }
  function insertRawBlock(view, html) {
    view.dispatch(rawBlockTransaction(view.state, html).scrollIntoView());
    view.focus();
  }
  function keepBareBreaks(html) {
    if (html.indexOf("data-dw-bare") < 0) return html;
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const ends = Array.from(tpl.content.querySelectorAll("p[data-dw-bare]")).filter(
      (p) => p.lastChild && p.lastChild.nodeName == "BR"
    );
    if (!ends.length) return html;
    ends.forEach((p) => p.appendChild(document.createElement("span")));
    return tpl.innerHTML;
  }
  var brokenClipboardAPI2 = (() => {
    const nav2 = typeof navigator != "undefined" ? navigator : null;
    const agent2 = nav2 && nav2.userAgent || "";
    const edge = /Edge\/(\d+)/.exec(agent2);
    const msie = /MSIE \d/.exec(agent2);
    const trident = /Trident\/(?:[7-9]|\d{2,})\..*rv:(\d+)/.exec(agent2);
    if (msie || trident || edge) {
      const version2 = msie ? document.documentMode : trident ? +trident[1] : +edge[1];
      return version2 < 15;
    }
    const ios2 = !!nav2 && /Apple Computer/.test(nav2.vendor) && (/Mobile\/\w+/.test(agent2) || nav2.maxTouchPoints > 2);
    const webkit2 = typeof document != "undefined" && "webkitFontSmoothing" in document.documentElement.style;
    const version = webkit2 ? +(/\bAppleWebKit\/(\d+)/.exec(agent2) || [0, 0])[1] : 0;
    return ios2 && version < 604;
  })();
  function offscreenTextarea(view) {
    const area = view.dom.parentNode.appendChild(document.createElement("textarea"));
    area.style.cssText = "position: fixed; left: -10000px; top: 10px";
    return area;
  }
  function capturePlainText(view, event) {
    const area = offscreenTextarea(view);
    area.focus();
    setTimeout(() => {
      const text = area.value;
      area.remove();
      view.focus();
      if (text) view.pasteText(text, event);
    }, 50);
  }
  function copyPlainText(view, event) {
    const { selection } = view.state;
    if (selection.empty) return false;
    const { content } = selection.content();
    const area = offscreenTextarea(view);
    area.value = content.textBetween(0, content.size, "\n\n", (leaf) => {
      if (leaf.type.name == "hard_break") return "\n";
      return leaf.attrs.src || leaf.attrs.name || leaf.attrs.html || "";
    });
    view.dom.blur();
    area.focus();
    area.select();
    area.setSelectionRange(0, area.value.length);
    if (event.type == "cut")
      view.dispatch(view.state.tr.deleteSelection().setMeta("uiEvent", "cut"));
    setTimeout(() => {
      area.remove();
      view.focus();
    }, 50);
    return true;
  }
  function isSource($pos) {
    return $pos.parent.type.name == "html_block";
  }
  function sliceText(slice2) {
    return slice2.content.textBetween(0, slice2.content.size, "\n", (leaf) => {
      if (leaf.type.name == "hard_break") return "\n";
      return leaf.attrs.html || "";
    });
  }
  var BLOCK_LEVEL = new Set(
    "address article aside blockquote caption center cut dd details dialog dir div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li lj-cut main menu nav ol p pre section summary table tbody td tfoot th thead tr ul".split(" ")
  );
  var UNSEEN = new Set("base link meta noscript script style template title".split(" "));
  var WHITE_SPACE = /^[ \t\r\n\f]*$/;
  function isLayout(node) {
    if (!WHITE_SPACE.test(node.data)) return false;
    const sides = ["previousSibling", "nextSibling"].map((step) => {
      let n = node[step];
      while (n && (n.nodeType == 8 || n.nodeType == 3 && WHITE_SPACE.test(n.data) || UNSEEN.has(n.localName)))
        n = n[step];
      return n;
    });
    const isBlock = (n) => !!n && BLOCK_LEVEL.has(n.localName);
    return sides.some(isBlock) && sides.every((n) => !n || isBlock(n));
  }
  function htmlText(html) {
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    let out = "";
    let from2 = null;
    let to = 0;
    let lines = 0;
    let open = false;
    const add = (str) => {
      if (!open && lines) out += "\n";
      open = true;
      out += str;
    };
    const endLine = () => {
      if (open) lines++;
      open = false;
    };
    const walk2 = (parent) => parent.childNodes.forEach((node) => {
      if (node.nodeType == 3 && !isLayout(node)) {
        add(node.data);
        if (from2 === null) from2 = out.length - node.data.length;
        to = out.length;
      }
      if (node.nodeType != 1 || UNSEEN.has(node.localName)) return;
      if (node.localName == "br") return add("\n");
      if (!BLOCK_LEVEL.has(node.localName)) return walk2(node);
      endLine();
      const before = lines;
      walk2(node);
      endLine();
      if (lines == before) {
        add("");
        endLine();
      }
    });
    walk2(tpl.content);
    return from2 === null ? "" : out.slice(from2, to);
  }
  function insertDrop(view, event, slice2, settings) {
    const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
    if (!coords) return;
    const { doc: doc3 } = view.state;
    const place = (dropped2) => {
      const at2 = dropPoint(doc3, coords.pos, dropped2);
      return at2 == null ? coords.pos : at2;
    };
    let dropped = slice2;
    let at = place(dropped);
    if (!isSource(doc3.resolve(at))) {
      dropped = filterSlice(slice2, settings);
      if (dropped !== slice2 && !hasContent2(dropped)) return;
      at = place(dropped);
    }
    const tr = view.state.tr;
    let node = null;
    if (isSource(doc3.resolve(at))) {
      const text = sliceText(dropped);
      if (text) tr.insertText(text, at);
    } else if (dropped.content.size) {
      const { content, openStart, openEnd } = dropped;
      if (!openStart && !openEnd && content.childCount == 1) node = content.firstChild;
      if (node) tr.replaceRangeWith(at, at, node);
      else tr.replaceRange(at, at, dropped);
    }
    if (!tr.docChanged) return;
    const $at = tr.doc.resolve(at);
    const selectable = node && NodeSelection.isSelectable(node);
    if (selectable && $at.nodeAfter && $at.nodeAfter.sameMarkup(node)) {
      tr.setSelection(new NodeSelection($at));
    } else {
      let end = tr.mapping.map(at);
      tr.mapping.maps[tr.mapping.maps.length - 1].forEach((from2, to, newFrom, newTo) => {
        end = newTo;
      });
      tr.setSelection(TextSelection.between($at, tr.doc.resolve(end)));
    }
    view.focus();
    view.dispatch(tr.setMeta("uiEvent", "drop"));
  }
  var STYLED_BLOCKS = /* @__PURE__ */ new Set(["html_textblock", "html_container", "html_mixed"]);
  function closeStyledBlocks(slice2) {
    const { content } = slice2;
    const start = slice2.openStart && content.firstChild && STYLED_BLOCKS.has(content.firstChild.type.name);
    const end = slice2.openEnd && content.lastChild && STYLED_BLOCKS.has(content.lastChild.type.name);
    if (!start && !end) return slice2;
    return new Slice(content, start ? 0 : slice2.openStart, end ? 0 : slice2.openEnd);
  }
  function pasteIntoEmptyBlock(view, slice2) {
    if (!slice2.openStart) return false;
    const pasted = slice2.content.firstChild;
    if (!pasted || !pasted.isTextblock || !pasted.attrs.extra) return false;
    const { $from, $to } = view.state.selection;
    const dest = $from.parent;
    if (dest.type.name != "paragraph" || !$from.sameParent($to)) return false;
    if ($to.parentOffset - $from.parentOffset != dest.content.size) return false;
    let extra = dest.attrs.extra;
    for (const [prop, value] of styleOfExtra(pasted.attrs.extra)) {
      extra = extraWithStyle(extra, prop, value);
      if (extra === void 0) return false;
    }
    const attrs = pasted.type == dest.type ? Object.assign({}, dest.attrs, { extra }) : Object.assign({}, pasted.attrs, { extra });
    const tr = view.state.tr.replaceSelection(slice2);
    const start = $from.before();
    const merged = tr.doc.nodeAt(start);
    if (!merged || !merged.isTextblock || !merged.textContent.startsWith(pasted.textContent))
      return false;
    tr.setNodeMarkup(start, pasted.type, attrs);
    view.dispatch(tr.scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
    return true;
  }
  function pastePlugin(settings) {
    const comment = () => !!settings && isCommentProfile(settings.profile);
    const clipboard = (event) => brokenClipboardAPI2 ? null : event.clipboardData;
    const copy2 = (view, event) => {
      if (!settings || settings.profile != "anon" || clipboard(event)) return false;
      return copyPlainText(view, event);
    };
    let removed = false;
    let shaped = false;
    return new Plugin({
      props: {
        handleDOMEvents: {
          // These run before ProseMirror's own clipboard handling, whose
          // fallbacks put rich content into the page.
          paste(view, event) {
            const data = clipboard(event);
            const html = data ? data.getData("text/html") : "";
            const text = data ? data.getData("text/plain") || data.getData("Text") || data.getData("text/uri-list") : "";
            const into = view.state.selection.$from.parent.type;
            const oneLine = into.name == "details_summary";
            if ((into.spec.code || oneLine) && (text || html)) {
              event.preventDefault();
              const source = text || htmlText(html);
              if (source)
                view.dispatch(
                  view.state.tr.insertText(
                    oneLine ? source.replace(/\s*[\r\n]\s*/g, " ") : source.replace(/\r\n?/g, "\n")
                  ).scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste")
                );
              return true;
            }
            if (!comment()) return false;
            if (!data) {
              capturePlainText(view, event);
              return true;
            }
            if ((html || text) && !view.composing) return false;
            event.preventDefault();
            if (html) view.pasteHTML(html, event);
            else if (text) view.pasteText(text, event);
            return true;
          },
          copy: copy2,
          cut: copy2,
          // Where ProseMirror can't tell where a drop landed, it leaves
          // it to the browser, which would insert it as it is.
          drop(view, event) {
            if (!comment()) return false;
            if (view.posAtCoords({ left: event.clientX, top: event.clientY }))
              return false;
            event.preventDefault();
            return true;
          }
        },
        handlePaste(view, event, slice2) {
          if (comment()) return !slice2.content.size || pasteIntoEmptyBlock(view, slice2);
          if (event.clipboardData) {
            if (view.state.selection.$from.parent.type.spec.code) return false;
            const raw = rawBlockFromText(event.clipboardData.getData("text/plain"));
            if (raw) {
              insertRawBlock(view, raw);
              return true;
            }
          }
          return pasteIntoEmptyBlock(view, slice2);
        },
        transformPastedHTML(source) {
          const own = /data-pm-slice|data-dw-/.test(source);
          const html = own ? source : sizePastedImages(source);
          if (!comment()) {
            if (own) return keepBareBreaks(html);
            const imported = importPastedHTML(html);
            shaped = imported !== html;
            return keepBareBreaks(imported);
          }
          const filtered = filterPastedHTML(html, settings);
          removed = filtered.removed;
          return filtered.html;
        },
        transformPasted(slice2, view, plain) {
          const stripped = removed;
          removed = false;
          const closeBlocks = shaped;
          shaped = false;
          if (!comment() && closeBlocks) return closeStyledBlocks(slice2);
          if (!comment() || plain) return slice2;
          if (view && view.dragging && view.dragging.slice == slice2) return slice2;
          const filtered = filterSlice(slice2, settings);
          const emptied = (stripped || filtered !== slice2) && !hasContent2(filtered);
          return emptied ? Slice.empty : filtered;
        },
        // moved is ProseMirror's decision at the time of the drop. A move
        // only rearranges the document, so it's left alone. Anything else,
        // a copy within the editor or a drop from outside, is new content
        // like any paste, and is always put in here: left to ProseMirror,
        // it would insert the slice as it was before filtering.
        handleDrop(view, event, slice2, moved) {
          if (!comment() || moved) return false;
          insertDrop(view, event, slice2, settings);
          return true;
        }
      }
    });
  }

  // src/menu.js
  function icon(paths) {
    return '<svg class="dw-editor-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + paths + "</svg>";
  }
  var ICONS = {
    link: icon('<path d="M6.5 9.5l3-3"/><path d="M7 4.5l1-1a2.5 2.5 0 013.5 3.5l-1 1"/><path d="M9 11.5l-1 1A2.5 2.5 0 014.5 9l1-1"/>'),
    image: icon('<rect x="1.8" y="3" width="12.4" height="10" rx="1.2"/><circle cx="5.4" cy="6.4" r="1.1"/><path d="M2.5 12l3.6-3.4 2.6 2.4 2-1.8 3.3 2.8"/>'),
    embed: icon('<rect x="1.8" y="3" width="12.4" height="10" rx="1.2"/><path d="M6.6 5.8v4.4l3.6-2.2z" fill="currentColor"/>'),
    quote: icon('<path d="M3 11V8.2C3 6.2 4 5 5.8 4.6M8.6 11V8.2c0-2 1-3.2 2.8-3.6"/><path d="M3 11h2.6V8.2H3zM8.6 11h2.6V8.2H8.6z" fill="currentColor"/>'),
    cut: icon('<circle cx="4.4" cy="11.6" r="1.8"/><circle cx="11.6" cy="11.6" r="1.8"/><path d="M5.6 10.2L12 2.5M10.4 10.2L4 2.5"/>'),
    outdent: icon('<path d="M2.5 3h11M7 6.5h6.5M7 9.5h6.5M2.5 13h11"/><path d="M5 5.8L2.4 8 5 10.2z" fill="currentColor"/>'),
    indent: icon('<path d="M2.5 3h11M7 6.5h6.5M7 9.5h6.5M2.5 13h11"/><path d="M2.4 5.8L5 8 2.4 10.2z" fill="currentColor"/>'),
    alignLeft: icon('<path d="M2.5 3.5h11M2.5 6.5h7M2.5 9.5h11M2.5 12.5h7"/>'),
    alignCenter: icon('<path d="M2.5 3.5h11M4.5 6.5h7M2.5 9.5h11M4.5 12.5h7"/>'),
    alignRight: icon('<path d="M2.5 3.5h11M6.5 6.5h7M2.5 9.5h11M6.5 12.5h7"/>'),
    alignJustify: icon('<path d="M2.5 3.5h11M2.5 6.5h11M2.5 9.5h11M2.5 12.5h11"/>'),
    table: icon('<rect x="1.8" y="2.5" width="12.4" height="11" rx="1"/><path d="M1.8 6.2h12.4M1.8 9.9h12.4M6 2.5v11M10 2.5v11"/>'),
    textColor: icon('<path d="M4.5 11L8 2.5 11.5 11M5.7 8h4.6"/>'),
    highlight: icon('<path d="M9.8 2.6l3.6 3.6-5.6 5.6H4.2V8.2z"/><path d="M6.4 6l3.6 3.6"/>'),
    removeColor: icon('<path d="M4.5 11L8 2.5 11.5 11M5.7 8h4.6"/><path d="M2.5 2.5l11 11"/>'),
    poll: icon('<path d="M2.5 13.5h11"/><rect x="3" y="7" width="2.2" height="6"/><rect x="6.9" y="3" width="2.2" height="10"/><rect x="10.8" y="9" width="2.2" height="4"/>')
  };
  function markActive(state, type) {
    const { from: from2, $from, to, empty: empty2 } = state.selection;
    if (empty2) return !!type.isInSet(state.storedMarks || $from.marks());
    return state.doc.rangeHasMark(from2, to, type);
  }
  function makeEditLink(strings) {
    return function(state, dispatch, view) {
      const links = selectedLinks(state);
      if (!dispatch) return !!links || !state.selection.$from.parent.type.spec.code;
      linkDialog(strings, links).then((href) => {
        if (view.isDestroyed) return;
        const current = view.state;
        if (links) {
          if ((href || href === false) && current.doc === state.doc)
            view.dispatch(changeLinks(current, links, href));
        } else if (href) {
          const empty2 = current.selection.empty;
          view.dispatch(empty2 ? insertLink(current, href) : linkSelection(current, href));
        }
        view.focus();
      });
      return true;
    };
  }
  function makeInsertImage(schema2, strings, onImage) {
    return function(state, dispatch, view) {
      if (!dispatch) return true;
      const edit = imageSelected(state) ? imageEdit(view) : void 0;
      if (onImage) {
        onImage(edit);
        return true;
      }
      imageDialog(strings, edit && edit.values).then((values) => {
        if (!values || !values.src) return;
        if (edit) {
          edit.apply(values);
          return;
        }
        view.dispatch(view.state.tr.replaceSelectionWith(newImage(schema2, values), false));
        view.focus();
      });
      return true;
    };
  }
  function makeInsertUser(schema2, strings) {
    return function(state, dispatch, view) {
      if (!dispatch) return true;
      userDialog(strings).then((values) => {
        if (!values || !values.name) return;
        const node = schema2.nodes.user.create({
          name: values.name,
          site: values.site || ""
        });
        view.dispatch(view.state.tr.replaceSelectionWith(node, false));
        view.focus();
      });
      return true;
    };
  }
  function makeInsertEmbed(strings) {
    return function(state, dispatch, view) {
      if (!dispatch) return true;
      embedDialog(strings).then((code2) => {
        if (code2) insertRawBlock(view, code2);
      });
      return true;
    };
  }
  function makeInsertPoll(pollUrl) {
    return function(state, dispatch) {
      if (dispatch) window.open(pollUrl, "_blank");
      return true;
    };
  }
  function makeInsertTable(schema2, strings) {
    return function(state, dispatch, view) {
      const insert = insertTable(schema2, 1, 1);
      if (!dispatch) return insert(state);
      tableDialog(strings).then((size) => {
        if (!size) return;
        insertTable(schema2, size.rows, size.cols)(view.state, view.dispatch);
        view.focus();
      });
      return true;
    };
  }
  var FONT_SIZES2 = [
    "10px",
    "12px",
    "14px",
    "16px",
    "18px",
    "20px",
    "24px",
    "28px",
    "32px",
    "40px",
    "48px"
  ];
  function insertHr(schema2) {
    return function(state, dispatch) {
      if (dispatch)
        dispatch(
          state.tr.replaceSelectionWith(schema2.nodes.horizontal_rule.create()).scrollIntoView()
        );
      return true;
    };
  }
  var NO_COLOR = "#010101";
  function blockOptions(schema2, strings) {
    return [
      { value: "paragraph", label: strings.blockParagraph, type: schema2.nodes.paragraph },
      ...[1, 2, 3, 4].map((level) => ({
        value: "heading" + level,
        label: strings.blockHeading + " " + level,
        type: schema2.nodes.heading,
        attrs: { level }
      })),
      { value: "code_block", label: strings.blockCode, type: schema2.nodes.code_block },
      { value: "html_block", label: strings.blockHtml, type: schema2.nodes.html_block }
    ];
  }
  function buildToolbar(schema2, strings, pageOptions) {
    const options = pageOptions || {};
    const comment = isCommentProfile(options.profile);
    const anon = options.profile == "anon";
    const noMargins = () => comment;
    const editLink = makeEditLink(strings);
    const insertImage2 = makeInsertImage(schema2, strings, options.onImage);
    const editImage = (state, dispatch, view) => imageSelected(state) && insertImage2(state, dispatch, view);
    const dom = document.createElement("div");
    dom.className = "dw-editor-toolbar";
    dom.setAttribute("role", "toolbar");
    dom.setAttribute("aria-label", strings.toolbarLabel);
    const row = document.createElement("div");
    row.className = "dw-editor-toolbar-row";
    dom.appendChild(row);
    const updaters = [];
    let currentView = null;
    function addGroup() {
      const group2 = document.createElement("span");
      group2.className = "dw-editor-toolbar-group";
      row.appendChild(group2);
      return group2;
    }
    function addButton(group2, spec) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dw-editor-button dw-editor-button-" + spec.name;
      btn.title = spec.title;
      btn.setAttribute("aria-label", spec.title);
      btn.innerHTML = spec.html;
      if (spec.opensDialog) btn.setAttribute("data-dw-dialog", "");
      btn.addEventListener("mousedown", (e) => e.preventDefault());
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        if (!currentView) return;
        spec.command(currentView.state, currentView.dispatch, currentView);
        currentView.focus();
      });
      group2.appendChild(btn);
      updaters.push((view) => {
        btn.disabled = !spec.command(view.state, null, view);
        if (spec.active)
          btn.setAttribute("aria-pressed", spec.active(view.state) ? "true" : "false");
        if (spec.editing) {
          const editing = spec.editing(view.state);
          btn.classList.toggle("dw-editor-button-editing", editing);
          btn.title = editing ? spec.editTitle : spec.title;
          btn.setAttribute("aria-label", btn.title);
        }
      });
    }
    function addColorPicker(group2, spec) {
      const wrap2 = document.createElement("span");
      wrap2.className = "dw-editor-button dw-editor-color dw-editor-button-" + spec.name;
      wrap2.title = spec.title;
      wrap2.innerHTML = spec.html;
      const bar = document.createElement("span");
      bar.className = "dw-editor-color-bar";
      wrap2.appendChild(bar);
      const input = document.createElement("input");
      input.type = "color";
      input.setAttribute("aria-label", spec.title);
      wrap2.appendChild(input);
      input.addEventListener("change", () => {
        if (!currentView) return;
        const value = normalizeColor(input.value);
        if (value)
          setTextStyle(schema2, spec.attr, value)(currentView.state, currentView.dispatch);
        currentView.focus();
      });
      group2.appendChild(wrap2);
      updaters.push((view) => {
        const enabled = setTextStyle(schema2, spec.attr, null)(view.state, null);
        input.disabled = !enabled;
        wrap2.classList.toggle("dw-editor-disabled", !enabled);
        const current = currentTextStyle(view.state, schema2)[spec.attr];
        bar.style.backgroundColor = current || "";
        input.value = normalizeColor(current) || NO_COLOR;
      });
    }
    function addFontSize(group2) {
      const sizeSelect = document.createElement("select");
      sizeSelect.className = "dw-editor-sizeselect";
      sizeSelect.setAttribute("aria-label", strings.fontSize);
      sizeSelect.title = strings.fontSize;
      const option = (value, label) => {
        const el = document.createElement("option");
        el.value = value;
        el.textContent = label;
        sizeSelect.appendChild(el);
        return el;
      };
      option("", strings.fontSize);
      const other = option("current", "");
      other.hidden = true;
      FONT_SIZES2.forEach((size) => option(size, size));
      option("custom", strings.fontSizeCustom);
      option("default", strings.fontSizeDefault);
      const apply2 = (value) => {
        setTextStyle(schema2, "fontSize", value)(currentView.state, currentView.dispatch);
        currentView.focus();
      };
      sizeSelect.addEventListener("change", () => {
        if (!currentView) return;
        const choice = sizeSelect.value;
        if (choice == "custom") {
          const view = currentView;
          textDialog(strings.fontSizeCustomTitle, strings, "").then((text) => {
            if (text == null || !text.trim()) return view.focus();
            const size = normalizeFontSize(text);
            if (!size) {
              window.alert(strings.fontSizeInvalid);
              return view.focus();
            }
            apply2(size);
          });
        } else if (choice == "default") {
          apply2(null);
        } else if (choice && choice != "current") {
          apply2(choice);
        }
        if (currentView) toolbarUpdate(currentView);
      });
      group2.appendChild(sizeSelect);
      updaters.push((view) => {
        sizeSelect.disabled = !setTextStyle(schema2, "fontSize", null)(view.state, null);
        const current = currentTextStyle(view.state, schema2).fontSize;
        other.hidden = true;
        if (!current) {
          sizeSelect.value = "";
        } else if (FONT_SIZES2.indexOf(current) >= 0) {
          sizeSelect.value = current;
        } else {
          other.textContent = current;
          other.hidden = false;
          sizeSelect.value = "current";
        }
      });
    }
    function addDropdown(group2, spec) {
      const wrap2 = document.createElement("span");
      wrap2.className = "dw-editor-dropdown dw-editor-dropdown-" + spec.name;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dw-editor-button dw-editor-dropdown-button";
      btn.title = spec.title;
      btn.setAttribute("aria-label", spec.title);
      btn.setAttribute("aria-haspopup", "menu");
      btn.setAttribute("aria-expanded", "false");
      const face = document.createElement("span");
      face.className = "dw-editor-dropdown-face";
      btn.appendChild(face);
      const caret = document.createElement("span");
      caret.className = "dw-editor-dropdown-caret";
      caret.setAttribute("aria-hidden", "true");
      btn.appendChild(caret);
      wrap2.appendChild(btn);
      const popup = document.createElement("div");
      popup.className = "dw-editor-dropdown-menu";
      popup.setAttribute("role", "menu");
      popup.hidden = true;
      wrap2.appendChild(popup);
      const items = spec.items.map((item) => {
        if (item == "separator") {
          const hr = document.createElement("div");
          hr.className = "dw-editor-dropdown-separator";
          hr.setAttribute("role", "separator");
          popup.appendChild(hr);
          return null;
        }
        const el = document.createElement("button");
        el.type = "button";
        el.className = "dw-editor-dropdown-item";
        el.setAttribute("role", item.checked ? "menuitemradio" : "menuitem");
        if (item.opensDialog) el.setAttribute("data-dw-dialog", "");
        el.innerHTML = (item.icon || "") + "<span></span>";
        el.lastChild.textContent = item.label;
        el.addEventListener("mousedown", (e) => e.preventDefault());
        el.addEventListener("click", (e) => {
          e.preventDefault();
          close2();
          if (!currentView) return;
          currentView.focus();
          item.command(currentView.state, currentView.dispatch, currentView);
        });
        popup.appendChild(el);
        return { el, item };
      });
      function onOutside(e) {
        if (!wrap2.contains(e.target)) close2();
      }
      function open() {
        if (currentView) toolbarUpdate(currentView);
        popup.hidden = false;
        keepInside(popup);
        btn.setAttribute("aria-expanded", "true");
        document.addEventListener("mousedown", onOutside, true);
        const first = items.find((entry) => entry && !entry.el.disabled);
        if (first) first.el.focus();
      }
      function close2() {
        popup.hidden = true;
        btn.setAttribute("aria-expanded", "false");
        document.removeEventListener("mousedown", onOutside, true);
      }
      btn.addEventListener("mousedown", (e) => e.preventDefault());
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        if (popup.hidden) open();
        else close2();
      });
      popup.addEventListener("keydown", (e) => {
        const enabled = items.filter((entry) => entry && !entry.el.disabled);
        const at = enabled.findIndex((entry) => entry.el == document.activeElement);
        if (e.key == "Escape") {
          e.preventDefault();
          close2();
          btn.focus();
        } else if ((e.key == "ArrowDown" || e.key == "ArrowUp") && enabled.length) {
          e.preventDefault();
          const step = e.key == "ArrowDown" ? 1 : -1;
          enabled[(at + step + enabled.length) % enabled.length].el.focus();
        }
      });
      group2.appendChild(wrap2);
      updaters.push((view) => {
        face.innerHTML = spec.icon(view.state);
        let any = false;
        items.forEach((entry) => {
          if (!entry) return;
          entry.el.disabled = !entry.item.command(view.state, null, view);
          if (!entry.el.disabled) any = true;
          if (entry.item.checked)
            entry.el.setAttribute(
              "aria-checked",
              entry.item.checked(view.state) ? "true" : "false"
            );
        });
        btn.disabled = !any;
        if (!any) close2();
      });
    }
    function toolbarUpdate(view) {
      updaters.forEach((fn) => fn(view));
    }
    function keepInside(popup) {
      popup.style.left = "";
      popup.style.right = "";
      const box = dom.getBoundingClientRect();
      const rect = popup.getBoundingClientRect();
      let shift2 = 0;
      if (rect.right > box.right) shift2 = box.right - rect.right;
      if (rect.left + shift2 < box.left) shift2 = box.left - rect.left;
      if (shift2) {
        popup.style.left = popup.offsetLeft + shift2 + "px";
        popup.style.right = "auto";
      }
    }
    let group = addGroup();
    addButton(group, { name: "undo", title: strings.undo, html: "&#8617;", command: undo });
    addButton(group, { name: "redo", title: strings.redo, html: "&#8618;", command: redo });
    group = addGroup();
    const blockChoices = blockOptions(schema2, strings);
    const select = document.createElement("select");
    select.className = "dw-editor-blockselect";
    select.setAttribute("aria-label", strings.blockLabel);
    blockChoices.forEach((opt) => {
      const el = document.createElement("option");
      el.value = opt.value;
      el.textContent = opt.label;
      select.appendChild(el);
    });
    select.addEventListener("change", () => {
      if (!currentView) return;
      const opt = blockChoices.find((o) => o.value == select.value);
      if (opt) {
        setBlockType2(opt.type, opt.attrs)(currentView.state, currentView.dispatch);
        currentView.focus();
      }
    });
    group.appendChild(select);
    updaters.push((view) => {
      const $from = view.state.selection.$from;
      const parent = $from.parent;
      let value = "paragraph";
      if (parent.type == schema2.nodes.heading) value = "heading" + parent.attrs.level;
      else if (parent.type == schema2.nodes.code_block) value = "code_block";
      else if (parent.type == schema2.nodes.html_block) value = "html_block";
      select.value = value;
    });
    group = addGroup();
    [
      { name: "strong", title: strings.bold, html: "<strong>B</strong>", mark: schema2.marks.strong },
      { name: "em", title: strings.italic, html: "<em>I</em>", mark: schema2.marks.em },
      { name: "underline", title: strings.underline, html: "<u>U</u>", mark: schema2.marks.underline },
      { name: "strike", title: strings.strike, html: "<s>S</s>", mark: schema2.marks.strike },
      {
        name: "code",
        title: strings.codeMark,
        html: '<span class="dw-editor-mono">Aa</span>',
        mark: schema2.marks.code
      }
    ].forEach((spec) => {
      addButton(group, {
        name: spec.name,
        title: spec.title,
        html: spec.html,
        command: toggleMark(spec.mark),
        active: (state) => markActive(state, spec.mark)
      });
    });
    if (!anon) {
      group = addGroup();
      addColorPicker(group, {
        name: "text-color",
        title: strings.textColor,
        html: ICONS.textColor,
        attr: "color"
      });
      addColorPicker(group, {
        name: "highlight",
        title: strings.highlight,
        html: ICONS.highlight,
        attr: "background"
      });
      addButton(group, {
        name: "remove-color",
        title: strings.removeColor,
        html: ICONS.removeColor,
        command: setTextStyles(schema2, { color: null, background: null })
      });
      addFontSize(group);
    }
    group = addGroup();
    addButton(group, {
      name: "link",
      title: strings.link,
      html: ICONS.link,
      command: editLink,
      editing: (state) => !!selectedLinks(state),
      editTitle: strings.linkEditTitle,
      opensDialog: true
    });
    addButton(group, {
      name: "image",
      title: strings.image,
      html: ICONS.image,
      command: insertImage2,
      opensDialog: true
    });
    if (!anon) addDropdown(group, {
      name: "table",
      title: strings.tableMenu,
      icon: () => ICONS.table,
      items: [
        { label: strings.table, command: makeInsertTable(schema2, strings), opensDialog: true },
        "separator",
        { label: strings.tableRowBefore, command: addRowBefore },
        { label: strings.tableRowAfter, command: addRowAfter },
        { label: strings.tableColBefore, command: addColumnBefore },
        { label: strings.tableColAfter, command: addColumnAfter },
        { label: strings.tableDeleteRow, command: deleteRow },
        { label: strings.tableDeleteCol, command: deleteColumn },
        "separator",
        { label: strings.tableMerge, command: mergeCells },
        { label: strings.tableSplit, command: splitCell },
        // The table's first row and column, wherever the cursor is in it
        // (the library's toggleHeaderRow acts on the cursor's own row).
        { label: strings.tableHeaderRow, command: toggleHeader("row") },
        { label: strings.tableHeaderCol, command: toggleHeader("column") },
        "separator",
        { label: strings.tableDelete, command: deleteTable }
      ]
    });
    addButton(group, {
      name: "user",
      title: strings.user,
      html: "@",
      command: makeInsertUser(schema2, strings),
      opensDialog: true
    });
    if (options.canEmbed && !comment)
      addButton(group, {
        name: "embed",
        title: strings.embed,
        html: ICONS.embed,
        command: makeInsertEmbed(strings),
        opensDialog: true
      });
    if (options.pollUrl && !comment)
      addButton(group, {
        name: "poll",
        title: strings.poll,
        html: ICONS.poll,
        command: makeInsertPoll(options.pollUrl)
      });
    group = addGroup();
    addButton(group, {
      name: "bullet-list",
      title: strings.bulletList,
      html: "&#8226;&#8210;",
      command: listSelectedLines(schema2.nodes.bullet_list)
    });
    addButton(group, {
      name: "ordered-list",
      title: strings.orderedList,
      html: "1.&#8210;",
      command: listSelectedLines(schema2.nodes.ordered_list)
    });
    addButton(group, {
      name: "blockquote",
      title: strings.blockquote,
      html: ICONS.quote,
      command: wrapIn(schema2.nodes.blockquote)
    });
    addButton(group, {
      name: comment ? "details" : "cut",
      title: comment ? strings.details : strings.cut,
      html: ICONS.cut,
      command: comment ? insertDetails(schema2, strings.cutDefault) : insertCut(schema2)
    });
    addButton(group, {
      name: "hr",
      title: strings.hr,
      html: "&#8213;",
      command: insertHr(schema2)
    });
    addButton(group, {
      name: "outdent",
      title: strings.outdent,
      html: ICONS.outdent,
      command: outdent(schema2, noMargins)
    });
    addButton(group, {
      name: "indent",
      title: strings.indent,
      html: ICONS.indent,
      command: indent(schema2, noMargins)
    });
    const alignments = [
      { value: "left", label: strings.alignLeft, icon: ICONS.alignLeft },
      { value: "center", label: strings.alignCenter, icon: ICONS.alignCenter },
      { value: "right", label: strings.alignRight, icon: ICONS.alignRight },
      { value: "justify", label: strings.alignJustify, icon: ICONS.alignJustify }
    ];
    if (!anon) addDropdown(addGroup(), {
      name: "align",
      title: strings.alignLabel,
      icon: (state) => {
        const current = alignments.find((a) => a.value == blockAlignment(state));
        return (current || alignments[0]).icon;
      },
      items: alignments.map((a) => ({
        label: a.label,
        icon: a.icon,
        command: setAlignment(a.value),
        checked: (state) => blockAlignment(state) == a.value
      }))
    });
    const wide = window.matchMedia ? window.matchMedia("(min-width: 640px)") : null;
    const more = document.createElement("span");
    more.className = "dw-editor-more";
    const moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "dw-editor-button dw-editor-more-button";
    moreBtn.title = strings.more;
    moreBtn.setAttribute("aria-label", strings.more);
    moreBtn.setAttribute("aria-expanded", "false");
    moreBtn.innerHTML = "&#8943;";
    more.appendChild(moreBtn);
    row.appendChild(more);
    const morePanel = document.createElement("div");
    morePanel.className = "dw-editor-more-panel";
    morePanel.hidden = true;
    dom.appendChild(morePanel);
    const groups = Array.from(row.children).filter(
      (el) => el.classList.contains("dw-editor-toolbar-group")
    );
    function onOutsideMore(e) {
      if (dom.contains(e.target) || currentView && currentView.dom.contains(e.target)) return;
      if (e.target.closest && e.target.closest("dialog, [role=dialog], .dw-editor-dialog-backdrop, .reveal-modal-bg"))
        return;
      closeMore();
    }
    function closeMore() {
      morePanel.hidden = true;
      moreBtn.setAttribute("aria-expanded", "false");
      document.removeEventListener("click", onOutsideMore, true);
    }
    moreBtn.addEventListener("mousedown", (e) => e.preventDefault());
    moreBtn.addEventListener("click", (e) => {
      e.preventDefault();
      if (!morePanel.hidden) return closeMore();
      morePanel.hidden = false;
      moreBtn.setAttribute("aria-expanded", "true");
      document.addEventListener("click", onOutsideMore, true);
    });
    morePanel.addEventListener("click", (e) => {
      const button = e.target.closest("button");
      if (!button || button.classList.contains("dw-editor-dropdown-button")) return;
      if (button.hasAttribute("data-dw-dialog")) return;
      closeMore();
    });
    morePanel.addEventListener("keydown", (e) => {
      if (e.key != "Escape" || e.defaultPrevented) return;
      closeMore();
      moreBtn.focus();
    });
    function overflows() {
      const inBar = groups.filter((g) => g.parentNode == row);
      if (!inBar.length) return false;
      const box = row.getBoundingClientRect();
      const moreWidth = more.hidden ? 0 : more.getBoundingClientRect().width + 2;
      return inBar[inBar.length - 1].getBoundingClientRect().right > box.right - moreWidth + 0.5;
    }
    function layout() {
      groups.forEach((g) => row.insertBefore(g, more));
      more.hidden = true;
      const wrap2 = !!(wide && wide.matches);
      row.classList.toggle("dw-editor-toolbar-wrap", wrap2);
      if (wrap2 || !overflows()) return closeMore();
      more.hidden = false;
      for (let i2 = groups.length - 1; i2 > 1 && overflows(); i2--)
        morePanel.insertBefore(groups[i2], morePanel.firstChild);
    }
    if (typeof ResizeObserver == "function") {
      new ResizeObserver(() => layout()).observe(row);
    } else {
      const onResize = () => {
        if (!document.contains(dom)) return window.removeEventListener("resize", onResize);
        layout();
      };
      window.addEventListener("resize", onResize);
      setTimeout(onResize, 0);
    }
    return {
      dom,
      commands: { editLink, editImage },
      update(view) {
        currentView = view;
        toolbarUpdate(view);
      }
    };
  }

  // src/trailingnode.js
  function appendTrailingParagraph(state) {
    const last = state.doc.lastChild;
    if (last && last.type.name == "paragraph") return null;
    const para = state.schema.nodes.paragraph.create();
    return state.tr.insert(state.doc.content.size, para);
  }
  function trailingNode() {
    return new Plugin({
      key: new PluginKey("trailingNode"),
      appendTransaction(transactions, oldState, newState) {
        if (!transactions.some((tr2) => tr2.docChanged)) return null;
        const tr = appendTrailingParagraph(newState);
        if (tr) tr.setMeta("addToHistory", false);
        return tr;
      }
    });
  }

  // src/imageresize.js
  function sidesToSet(attrs) {
    const sides = ["width", "height"].filter((name) => attrs[name]);
    return sides.length ? sides : ["width"];
  }
  function styleSetsSize(attrs, sides, img) {
    const probe = document.createElement("span");
    probe.style.cssText = attrs.extra && attrs.extra.style || "";
    const style = probe.style;
    const logical = [style.inlineSize, style.blockSize];
    if ([style.width, style.height, ...logical].some((value) => value && value != "auto")) {
      return true;
    }
    const writingMode = logical.some(Boolean) && window.getComputedStyle(img).writingMode;
    const axes = writingMode && !writingMode.startsWith("horizontal") ? { width: style.blockSize, height: style.inlineSize } : { width: style.inlineSize, height: style.blockSize };
    return sides.every((name) => style[name] == "auto" || axes[name] == "auto");
  }
  function corner(img) {
    const style = window.getComputedStyle(img);
    const float = style.cssFloat || "none";
    const left = float == "right" || float == "none" && style.textAlign == "right";
    const rect = img.getBoundingClientRect();
    return { x: left ? rect.left : rect.right, y: rect.bottom, left };
  }
  function inView(view, img, point) {
    for (let el = img.parentNode; el; el = el.parentNode) {
      const style = el == view.dom ? null : window.getComputedStyle(el);
      const clips = !style || style.display != "inline" && /auto|scroll|hidden|clip/.test(
        [style.overflow, style.overflowX, style.overflowY].join(" ")
      );
      if (clips) {
        const rect = el.getBoundingClientRect();
        const left = rect.left + el.clientLeft;
        const top = rect.top + el.clientTop;
        if (point.x < left - 1 || point.x > left + el.clientWidth + 1 || point.y < top - 1 || point.y > top + el.clientHeight + 1)
          return false;
      }
      if (el == view.dom) return true;
    }
    return false;
  }
  var pixels = (value) => String(Math.max(1, Math.round(value)));
  function resizeHandle(view) {
    if (!window.PointerEvent) return {};
    const host = view.dom.parentNode;
    const handle = document.createElement("div");
    handle.className = "dw-editor-resize";
    handle.setAttribute("aria-hidden", "true");
    handle.hidden = true;
    host.appendChild(handle);
    let drag = null;
    let waiting = false;
    let destroyed = false;
    let watched = null;
    function target() {
      if (!view.editable || !imageSelected(view.state)) return null;
      const { from: from2, node } = view.state.selection;
      const img = view.nodeDOM(from2);
      if (!img || img.nodeName != "IMG" || !img.naturalWidth) return null;
      const sides = sidesToSet(node.attrs);
      if (styleSetsSize(node.attrs, sides, img)) return null;
      return { pos: from2, node, img, sides };
    }
    function place() {
      const found2 = drag || target();
      watch(found2 && found2.img);
      if (!found2) {
        handle.hidden = true;
        return;
      }
      const at = corner(found2.img);
      const visible = inView(view, found2.img, at);
      handle.hidden = !drag && !visible;
      handle.style.opacity = visible ? "" : "0";
      const box = host.getBoundingClientRect();
      handle.style.left = at.x - box.left - host.clientLeft + "px";
      handle.style.top = at.y - box.top - host.clientTop + "px";
      handle.classList.toggle("dw-editor-resize-left", at.left);
    }
    function schedule() {
      if (waiting) return;
      waiting = true;
      const run2 = () => {
        waiting = false;
        if (!destroyed) place();
      };
      if (window.requestAnimationFrame) window.requestAnimationFrame(run2);
      else setTimeout(run2, 0);
    }
    const observer = window.ResizeObserver ? new window.ResizeObserver(schedule) : null;
    function watch(img) {
      if (!observer || (img || null) === watched) return;
      if (watched) observer.unobserve(watched);
      watched = img || null;
      if (watched) observer.observe(watched);
    }
    function preview(size) {
      drag.size = size;
      drag.before.forEach(([name, value]) => {
        if (size) drag.img.setAttribute(name, size[name]);
        else if (value == null) drag.img.removeAttribute(name);
        else drag.img.setAttribute(name, value);
      });
    }
    function onMove(event) {
      if (event.pointerId != drag.id) return;
      const x = (drag.left ? -1 : 1) * (event.clientX - drag.x) / drag.width;
      const y = (event.clientY - drag.y) / drag.height;
      const scale = 1 + (Math.abs(x) > Math.abs(y) ? x : y);
      const atScale = (factor) => ({
        width: pixels(drag.width * factor),
        height: pixels(drag.height * factor)
      });
      const apply2 = (size) => {
        const same = drag.sides.every((name) => size[name] == pixels(drag[name]));
        preview(same ? null : size);
      };
      const wanted = atScale(scale);
      apply2(wanted);
      if (drag.size) {
        const rendered = window.getComputedStyle(drag.img);
        let fitted = scale;
        for (const side of ["width", "height"]) {
          const used = parseFloat(rendered[side]);
          if (!(used > 0)) continue;
          const difference = used - Number(wanted[side]);
          if (scale >= 1 && difference < -0.5) fitted = Math.min(fitted, used / drag[side]);
          if (scale < 1 && difference > 0.5) fitted = Math.max(fitted, used / drag[side]);
        }
        if (fitted != scale) apply2(atScale(fitted));
      }
      place();
    }
    function onUp(event) {
      if (event.pointerId != drag.id) return;
      onMove(event);
      finish(true);
    }
    function onCancel(event) {
      if (event.pointerId == drag.id) finish(false);
    }
    function onKey(event) {
      if (event.key != "Escape" && event.key != "Esc") return;
      event.preventDefault();
      event.stopPropagation();
      finish(false);
    }
    const dragEvents = [
      ["pointermove", onMove],
      ["pointerup", onUp],
      ["pointercancel", onCancel],
      ["keydown", onKey]
    ];
    function finish(save) {
      if (!drag) return;
      const done = drag;
      const size = done.size;
      preview(null);
      drag = null;
      dragEvents.forEach(([type, fn]) => document.removeEventListener(type, fn, true));
      if (save && size && !view.isDestroyed && view.state.doc.nodeAt(done.pos) === done.node) {
        const attrs = Object.assign({}, done.node.attrs);
        done.sides.forEach((name) => attrs[name] = size[name]);
        const tr = closeHistory(view.state.tr).setNodeMarkup(done.pos, null, attrs);
        tr.setSelection(NodeSelection.create(tr.doc, done.pos));
        view.dispatch(tr);
        view.focus();
      }
      schedule();
    }
    handle.addEventListener("pointerdown", (event) => {
      if (drag || event.button != 0 || event.isPrimary === false) return;
      const found2 = target();
      if (!found2) return;
      event.preventDefault();
      const style = window.getComputedStyle(found2.img);
      const width = parseFloat(style.width);
      const height = parseFloat(style.height);
      if (!(width > 0 && height > 0)) return;
      drag = Object.assign(found2, {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        width,
        height,
        left: corner(found2.img).left,
        before: found2.sides.map((name) => [name, found2.img.getAttribute(name)]),
        size: null
      });
      if (handle.setPointerCapture) handle.setPointerCapture(event.pointerId);
      dragEvents.forEach(([type, fn]) => document.addEventListener(type, fn, true));
    });
    host.addEventListener("scroll", schedule, true);
    host.addEventListener("load", schedule, true);
    window.addEventListener("resize", schedule);
    if (observer) {
      observer.observe(host);
      observer.observe(view.dom);
    }
    schedule();
    return {
      update() {
        const { selection } = view.state;
        if (drag && (selection.from != drag.pos || selection.node !== drag.node)) finish(false);
        schedule();
      },
      destroy() {
        finish(false);
        destroyed = true;
        host.removeEventListener("scroll", schedule, true);
        host.removeEventListener("load", schedule, true);
        window.removeEventListener("resize", schedule);
        if (observer) observer.disconnect();
        handle.remove();
      }
    };
  }
  function imageResize() {
    return new Plugin({ view: resizeHandle });
  }

  // src/index.js
  var SYNC_DELAY = 400;
  var DEFAULT_STRINGS = {
    toolbarLabel: "Formatting",
    undo: "Undo",
    redo: "Redo",
    blockLabel: "Paragraph style",
    blockParagraph: "Paragraph",
    blockHeading: "Heading",
    blockCode: "Code block",
    blockHtml: "HTML snippet",
    bold: "Bold",
    italic: "Italic",
    underline: "Underline",
    strike: "Strikethrough",
    codeMark: "Monospace",
    link: "Link",
    image: "Image",
    user: "User or community",
    bulletList: "Bulleted list",
    orderedList: "Numbered list",
    blockquote: "Quote",
    cut: "Cut tag",
    details: "Collapsible section",
    hr: "Horizontal line",
    outdent: "Unindent",
    indent: "Indent",
    more: "More",
    alignLabel: "Alignment",
    alignLeft: "Align left",
    alignCenter: "Center",
    alignRight: "Align right",
    alignJustify: "Justify",
    textColor: "Text color",
    highlight: "Highlight color",
    removeColor: "Remove text and highlight color",
    fontSize: "Text size",
    fontSizeCustom: "Other size...",
    fontSizeDefault: "Default size",
    fontSizeCustomTitle: "Text size (for example 18px, 1.5em or large)",
    fontSizeInvalid: "That isn't a text size the editor understands. Try something like 18px, 1.5em or large.",
    table: "Insert table...",
    tableTitle: "Insert table",
    tableRows: "Rows",
    tableCols: "Columns",
    tableMenu: "Table",
    tableRowBefore: "Insert row above",
    tableRowAfter: "Insert row below",
    tableColBefore: "Insert column left",
    tableColAfter: "Insert column right",
    tableDeleteRow: "Delete row",
    tableDeleteCol: "Delete column",
    tableMerge: "Merge cells",
    tableSplit: "Split cell",
    tableHeaderRow: "Toggle header row",
    tableHeaderCol: "Toggle header column",
    tableDelete: "Delete table",
    cutCaption: "Cut text",
    cutDefault: "Read more",
    htmlBlockLabel: "HTML snippet \xB7 added to your entry as-is",
    htmlBlockPlaceholder: "Paste HTML here, such as an embed code. To show code as text, use Code block instead.",
    pollLabel: "Poll",
    pollPosted: "Poll #[[id]]",
    pollView: "View poll",
    pollEditHTML: "Edit HTML",
    htmlBlockConvert: "Convert to rich text",
    htmlBlockConvertConfirm: "Convert this HTML to rich text? Some layout and formatting may be lost. You can undo it.",
    htmlBlockConvertNone: "This HTML can't be shown as rich text, so it has been left as it is.",
    cancel: "Cancel",
    ok: "OK",
    linkTitle: "Add link",
    linkUrl: "URL",
    linkEditTitle: "Edit link",
    linkRemove: "Remove link",
    imageTitle: "Add image",
    imageUrl: "Image URL",
    imageAlt: "Alt text",
    imageEditTitle: "Edit image",
    imageWidth: "Width (pixels)",
    imageHeight: "Height (pixels)",
    imageSizeHint: "Optional. Leave one or both blank to size them automatically.",
    imageSizeInvalid: "Enter a whole number of pixels, or leave it blank.",
    userTitle: "Link a user or community",
    userName: "Username",
    userSite: "Site",
    userSiteHint: "leave blank for this site",
    mentionLiteral: "use as typed",
    mentionCommunity: "community",
    poll: "Create a poll",
    embed: "Embed media",
    embedTitle: "Embed media",
    embedCode: "Paste the embed code"
  };
  var instances = {};
  var CASUAL_FORMATS = { html_casual1: 1, html_casual0: 1 };
  var MENTION_FORMATS = { html_casual1: 1, markdown0: 1 };
  var NEWLINE_FORMATS = { html_casual1: 1, html_casual0: 1, markdown0: 1 };
  function casualOptions(fromFormat, sites, autolink) {
    if (!NEWLINE_FORMATS[fromFormat]) return null;
    return {
      links: !!CASUAL_FORMATS[fromFormat] && autolink !== false,
      mentions: !!MENTION_FORMATS[fromFormat],
      sites
    };
  }
  function insertInline(view, node) {
    const { $from } = view.state.selection;
    if ($from.parent.type.spec.code) {
      const para = view.state.schema.nodes.paragraph.create(null, node);
      view.dispatch(view.state.tr.insert($from.after(), para).scrollIntoView());
    } else {
      view.dispatch(view.state.tr.replaceSelectionWith(node, false).scrollIntoView());
    }
    view.focus();
  }
  function mount(id, opts) {
    if (instances[id]) return instances[id];
    opts = opts || {};
    const textarea = opts.textarea || document.getElementById(id);
    if (!textarea) return null;
    const strings = Object.assign({}, DEFAULT_STRINGS, opts.strings || {});
    const sites = opts.icons && opts.icons.sites ? Object.keys(opts.icons.sites) : [];
    const casual = casualOptions(opts.fromFormat, sites, opts.autolink);
    const settings = {
      profile: opts.profile || "entry",
      allowedTags: opts.allowedTags ? new Set(opts.allowedTags) : null
    };
    const comment = isCommentProfile(settings.profile);
    const makeToolbar = () => buildToolbar(schema, strings, {
      onImage: opts.onImage,
      pollUrl: opts.pollUrl,
      canEmbed: !!opts.canEmbed,
      profile: settings.profile
    });
    const makeViews = () => buildViews({ strings, icons: opts.icons, profile: settings.profile });
    let toolbar = makeToolbar();
    const boxHeight = textarea.offsetHeight;
    const wrapper = document.createElement("div");
    wrapper.className = "dw-editor" + (comment ? " dw-editor-comment" : "");
    wrapper.appendChild(toolbar.dom);
    const state = EditorState.create({
      doc: importHTML(schema, textarea.value, { casual }),
      plugins: [
        // Mentions first: its handleKeyDown must see Enter/Tab/arrows
        // before the keymaps do. A logged-out commenter has no circle to
        // suggest from.
        ...comment && !opts.circleUrl ? [] : [
          mentionsPlugin({
            circleUrl: opts.circleUrl,
            strings,
            sites
          })
        ],
        buildInputRules(schema),
        ...buildKeymap(schema, toolbar.commands, () => isCommentProfile(settings.profile)),
        history(),
        dropCursor(),
        gapCursor(),
        trailingNode(),
        pastePlugin(settings),
        tableEditing(),
        activeHtmlBlock(),
        cutJoins(schema),
        cutChips(strings),
        imageResize()
      ]
    });
    let syncTimer = null;
    const instance = {
      view: null,
      textarea,
      wrapper,
      fromFormat: opts.fromFormat || "",
      // edited: the poster changed the document. stale: the textarea
      // doesn't reflect the document (we converted it, or they edited).
      edited: false,
      stale: !!casual,
      // Write the document into the textarea. Skipped while the textarea
      // already says the same thing, so an entry opened and saved without
      // edits is stored byte-for-byte as it was.
      sync(force, exportOpts) {
        if (syncTimer) {
          clearTimeout(syncTimer);
          syncTimer = null;
        }
        if (!instance.stale && !force) return;
        textarea.value = exportHTML(schema, instance.view.state.doc, exportOpts);
        instance.stale = false;
      },
      onSubmit: () => instance.sync(),
      setProfile(profile) {
        if (profile == settings.profile) return;
        settings.profile = profile;
        const next = makeToolbar();
        toolbar.dom.replaceWith(next.dom);
        toolbar = next;
        instance.view.setProps(makeViews());
        toolbar.update(instance.view);
      },
      reset() {
        if (syncTimer) clearTimeout(syncTimer);
        syncTimer = null;
        const plugins = instance.view.state.plugins;
        instance.view.updateState(EditorState.create({ schema, plugins }));
        textarea.value = "";
        instance.edited = false;
        instance.stale = false;
        toolbar.update(instance.view);
      }
    };
    instance.view = new EditorView(wrapper, __spreadProps(__spreadValues({
      state
    }, makeViews()), {
      dispatchTransaction(tr) {
        const view = instance.view;
        view.updateState(view.state.apply(tr));
        toolbar.update(view);
        if (tr.docChanged && !tr.getMeta("dwSeed")) {
          instance.edited = true;
          instance.stale = true;
          if (syncTimer) clearTimeout(syncTimer);
          syncTimer = setTimeout(() => instance.sync(), SYNC_DELAY);
          if (opts.onInput) opts.onInput();
        }
      },
      handleDoubleClickOn(view, pos, node, nodePos, event, direct) {
        if (!direct || node.type != schema.nodes.image) return false;
        view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePos)));
        return toolbar.commands.editImage(view.state, view.dispatch, view);
      },
      handleDOMEvents: {
        focus: () => {
          noNativeTableControls();
          return false;
        }
      }
    }));
    textarea.parentNode.insertBefore(wrapper, textarea);
    try {
      toolbar.update(instance.view);
      if (boxHeight > 0) instance.view.dom.style.height = boxHeight + "px";
      const seed = appendTrailingParagraph(instance.view.state);
      if (seed) {
        seed.setMeta("addToHistory", false);
        seed.setMeta("dwSeed", true);
        instance.view.dispatch(seed);
      }
    } catch (e) {
      instance.view.destroy();
      wrapper.remove();
      throw e;
    }
    textarea.style.display = "none";
    const form = textarea.form;
    if (form) {
      form.addEventListener("submit", instance.onSubmit, true);
      if (typeof form.submit == "function") {
        const nativeSubmit = form.submit;
        form.submit = function() {
          instance.sync();
          return nativeSubmit.apply(form, arguments);
        };
        instance.restoreSubmit = () => {
          delete form.submit;
        };
      }
    }
    instances[id] = instance;
    return instance;
  }
  function noNativeTableControls() {
    try {
      document.execCommand("enableObjectResizing", false, "false");
      document.execCommand("enableInlineTableEditing", false, "false");
    } catch (e) {
    }
  }
  function unmount(id, opts) {
    const instance = instances[id];
    if (!instance) return;
    opts = opts || {};
    const flatten = !!CASUAL_FORMATS[opts.toFormat];
    instance.sync(flatten, { flatten });
    if (instance.textarea.form) {
      instance.textarea.form.removeEventListener("submit", instance.onSubmit, true);
      if (instance.restoreSubmit) instance.restoreSubmit();
    }
    instance.view.destroy();
    instance.wrapper.remove();
    instance.textarea.style.display = "";
    delete instances[id];
  }
  function isActive(id) {
    return !!instances[id];
  }
  function flush(id) {
    const instance = instances[id];
    if (instance) instance.sync();
  }
  function isDirty(id) {
    const instance = instances[id];
    return !!instance && instance.edited;
  }
  function insertImage(id, values) {
    const instance = instances[id];
    if (!instance || !values || !values.src) return false;
    insertInline(instance.view, newImage(schema, values));
    return true;
  }
  function insertHTMLBlock(id, html) {
    const instance = instances[id];
    if (!instance) return false;
    insertRawBlock(instance.view, html || "");
    return true;
  }
  function focus(id) {
    const instance = instances[id];
    if (instance) instance.view.focus();
  }
  function setProfile(id, profile) {
    const instance = instances[id];
    if (instance) instance.setProfile(profile);
  }
  function reset(id) {
    const instance = instances[id];
    if (instance) instance.reset();
  }
  function appendQuote(id, text) {
    const instance = instances[id];
    if (!instance) return false;
    const view = instance.view;
    if (!text) {
      view.focus();
      return true;
    }
    const { paragraph, blockquote, hard_break } = schema.nodes;
    const lines = String(text).split(/\r\n?|\n/);
    let nodes2;
    if (lines.length == 1) {
      const q = schema.marks.html_mark.create({ tag: "q" });
      nodes2 = [paragraph.create(null, schema.text(lines[0], [q]))];
    } else {
      const inline = [];
      lines.forEach((line, i2) => {
        if (i2) inline.push(hard_break.create());
        if (line) inline.push(schema.text(line));
      });
      nodes2 = [blockquote.create(null, paragraph.create(null, inline)), paragraph.create()];
    }
    const { doc: doc3, tr } = view.state;
    const last = doc3.lastChild;
    const blank = last.type == paragraph && !last.content.size && !last.attrs.extra;
    tr.replaceWith(doc3.content.size - (blank ? last.nodeSize : 0), doc3.content.size, nodes2);
    tr.setSelection(Selection.atEnd(tr.doc));
    tr.setStoredMarks([]);
    view.dispatch(tr.scrollIntoView());
    view.focus();
    return true;
  }
  function getHTML(id) {
    const instance = instances[id];
    if (!instance) return null;
    return exportHTML(schema, instance.view.state.doc);
  }
  return __toCommonJS(index_exports);
})();
