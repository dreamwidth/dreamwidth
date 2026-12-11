// src/editor/src/keymap.js
//
// Keyboard shortcuts. Mod = Cmd on Mac, Ctrl elsewhere.
//
// Authors:
//     Mark Smith <mark@qq.is>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself.  For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

import { keymap } from "prosemirror-keymap";
import { baseKeymap, toggleMark, chainCommands, exitCode } from "prosemirror-commands";
import { undo, redo } from "prosemirror-history";
import { undoInputRule } from "prosemirror-inputrules";
import { splitListItem, liftListItem, sinkListItem } from "prosemirror-schema-list";
import { goToNextCell, isInTable } from "prosemirror-tables";
import {
    indent,
    outdent,
    inList,
    unjoinCut,
    exitCodeOnBlankLine,
    leaveSummary,
    backspaceInDetails,
    deleteInSummary,
    backspaceAfterDetails,
    deleteAtDetailsEnd,
} from "./commands.js";

function tabCommand(schema, direction, listCommand) {
    return (state, dispatch) => {
        if (inList(state, schema)) return listCommand(state, dispatch);
        if (isInTable(state)) return goToNextCell(direction)(state, dispatch);
        return false;
    };
}

export function buildKeymap(schema, commands, noMargins) {
    // Where margins can't be used, indent and outdent often have nothing to
    // do. The key is still taken: left alone, Cmd-[ goes back a page, away
    // from what's being written.
    const takeKey = (command) => (state, dispatch, view) =>
        command(state, dispatch, view) || !!(noMargins && noMargins());

    const keys = {
        "Mod-z": undo,
        "Shift-Mod-z": redo,
        "Mod-y": redo,
        "Mod-b": toggleMark(schema.marks.strong),
        "Mod-i": toggleMark(schema.marks.em),
        "Mod-u": toggleMark(schema.marks.underline),
        "Mod-`": toggleMark(schema.marks.code),
        "Mod-k": commands.editLink,

        Enter: chainCommands(
            commands.editImage,
            leaveSummary(schema),
            exitCodeOnBlankLine(schema),
            splitListItem(schema.nodes.list_item)
        ),
        "Mod-[": takeKey(outdent(schema, noMargins)),
        "Mod-]": takeKey(indent(schema, noMargins)),
        // Tab nests a list item and otherwise moves between table cells --
        // whichever the cursor is nearer to, so moving off the last cell of a
        // table never falls through to the list around it.
        Tab: tabCommand(schema, 1, sinkListItem(schema.nodes.list_item)),
        "Shift-Tab": tabCommand(schema, -1, liftListItem(schema.nodes.list_item)),

        // Leave a code/html block downward
        "Mod-Enter": exitCode,
        "Shift-Enter": chainCommands(exitCode, (state, dispatch) => {
            if (dispatch)
                dispatch(
                    state.tr
                        .replaceSelectionWith(schema.nodes.hard_break.create())
                        .scrollIntoView()
                );
            return true;
        }),
    };

    // Every key the base keymap deletes with (which differ on a Mac) joins
    // blocks, so each needs the same care around a collapsible section.
    const backward = chainCommands(backspaceInDetails(schema), backspaceAfterDetails(schema));
    const forward = chainCommands(deleteInSummary(schema), deleteAtDetailsEnd(schema));
    Object.keys(baseKeymap).forEach((key) => {
        if (/Backspace$|^Ctrl-h$/.test(key)) keys[key] = backward;
        else if (/Delete$|^(Alt|Ctrl)-d$/.test(key)) keys[key] = forward;
    });
    keys.Backspace = chainCommands(undoInputRule, unjoinCut(schema), backward);

    return [keymap(keys), keymap(baseKeymap)];
}
