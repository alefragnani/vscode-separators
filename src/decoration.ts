/*---------------------------------------------------------------------------------------------
*  Copyright (c) Alessandro Fragnani. All rights reserved.
*  Licensed under the GPLv3 License. See License.md in the project root for license information.
*--------------------------------------------------------------------------------------------*/

import { window, ThemeColor, TextEditor, Range, TextEditorDecorationType, DecorationRenderOptions, workspace } from "vscode";
import { DEFAULT_GREENISH_COLOR, } from "./constants";
import { Location, shouldHaveSeparatorAbove, shouldHaveSeparatorBelow } from "./symbols/location";
import { shiftTopLineAboveComment } from "./comments/comments";
import { symbolHasAtLeastNLines } from "./symbols/symbols";
import { SeparatorSymbol } from "./symbol";

export interface TextEditorDecorationTypePair {
    above: TextEditorDecorationType;
    below: TextEditorDecorationType;
    activeAbove: TextEditorDecorationType;
    activeBelow: TextEditorDecorationType;
}

function createTopLineDecoration(
    borderColor: string | ThemeColor, borderWidth: string, borderStyle: string, isWholeLine: boolean
): TextEditorDecorationType {
    const decorationOptions: DecorationRenderOptions = {
        isWholeLine,
        borderWidth: `${borderWidth} 0 0 0`,
        borderStyle: `${borderStyle}`,
        borderColor: borderColor
    };

    return window.createTextEditorDecorationType(decorationOptions);
}

function createBottomLineDecoration(
    borderColor: string | ThemeColor, borderWidth: string, borderStyle: string, isWholeLine: boolean
): TextEditorDecorationType {
    const decorationOptions: DecorationRenderOptions = {
        isWholeLine,
        borderWidth: `0 0 ${borderWidth} 0`,
        borderStyle: `${borderStyle}`,
        borderColor: borderColor
    };

    return window.createTextEditorDecorationType(decorationOptions);
}

function useOriginalGreenishSeparator(symbolKind: string): boolean {
    if (!["methods", "functions", "constructors"].includes(symbolKind)) {
        return false;
    }

    return workspace.getConfiguration("separators").get("useOriginalGreenishSeparator", false);
}

function getBorderColor(symbolKind: string): string | ThemeColor {
    if (useOriginalGreenishSeparator(symbolKind)) {
        return DEFAULT_GREENISH_COLOR;
    }
    
    return new ThemeColor(`separators.${symbolKind}.borderColor`);
}

function getActiveBorderColor(symbolKind: string): ThemeColor {
    return new ThemeColor(`separators.${symbolKind}.activeBorderColor`);
}

export function createTextEditorDecoration(symbolKind: string): TextEditorDecorationTypePair {

    const borderColor = getBorderColor(symbolKind);
    const activeBorderColor = getActiveBorderColor(symbolKind);
    const borderWidth = workspace.getConfiguration("separators").get(`${symbolKind}.borderWidth`, 1);
    const borderStyle = workspace.getConfiguration("separators").get(`${symbolKind}.borderStyle`, "solid");
    const isWholeLine = !workspace.getConfiguration("separators").get<boolean>("indentSeparators", false);

    return { 
        above: createTopLineDecoration(borderColor, `${borderWidth}px`, borderStyle, isWholeLine),
        below: createBottomLineDecoration(borderColor, `${borderWidth}px`, borderStyle, isWholeLine),
        activeAbove: createTopLineDecoration(activeBorderColor, `${borderWidth}px`, borderStyle, isWholeLine),
        activeBelow: createBottomLineDecoration(activeBorderColor, `${borderWidth}px`, borderStyle, isWholeLine)
    }
}

export function clearAllDecorations(symbolsDecorationsType: Map<string, TextEditorDecorationTypePair>) {
    const editor = window.activeTextEditor;
    if (!editor) {
        return;
    }

    const emptyRanges: Range[] = [];
    symbolsDecorationsType.forEach((decorationType) => {
        editor.setDecorations(decorationType.above, emptyRanges);
        editor.setDecorations(decorationType.below, emptyRanges);
        editor.setDecorations(decorationType.activeAbove, emptyRanges);
        editor.setDecorations(decorationType.activeBelow, emptyRanges);
    });
}

function separatorRange(editor: TextEditor, line: number, indent: boolean): Range {
    if (!indent || line >= editor.document.lineCount) {
        return new Range(line, 0, line, 0);
    }
    const textLine = editor.document.lineAt(line);
    return new Range(line, textLine.firstNonWhitespaceCharacterIndex, line, textLine.text.length);
}

export async function updateDecorationsInActiveEditor(activeEditor: TextEditor | undefined,
    symbols: SeparatorSymbol[],
    decorationType: TextEditorDecorationTypePair): Promise<number[]> {
    if (!activeEditor) {
        return [];
    }

    if (!symbols) {
        const bks: Range[] = [];
        activeEditor.setDecorations(decorationType.above, bks);
        activeEditor.setDecorations(decorationType.below, bks);
        return [];
    }

    const location = workspace.getConfiguration("separators").get<string>("location", Location.aboveTheSymbol);
    const indent = workspace.getConfiguration("separators").get<boolean>("indentSeparators", false);
    const minimumLineCount = workspace.getConfiguration("separators", window.activeTextEditor?.document).get<number>("minimumLineCount", 0);

    const rangesAbove: Range[] = [];
    const rangesBelow: Range[] = [];

    for (let i = 0; i < symbols.length; i++) {
        const element = symbols[i];
        const elementAbove = i === 0 ? undefined : symbols[i - 1];

        if (!symbolHasAtLeastNLines(element, minimumLineCount)) {
            continue;
        }
        
        if (shouldHaveSeparatorAbove(location)) {
            const topLine = await shiftTopLineAboveComment(activeEditor, element, elementAbove);
            const decorationAbove = separatorRange(activeEditor, topLine, indent);
            rangesAbove.push(decorationAbove);
        }
        
        if (shouldHaveSeparatorBelow(location)) {
            const decorationBelow = separatorRange(activeEditor, element.endLine, indent);
            rangesBelow.push(decorationBelow);
        }
    }

    activeEditor.setDecorations(decorationType.above, rangesAbove);
    activeEditor.setDecorations(decorationType.below, rangesBelow);

    return [
        ...rangesAbove.map(r => r.start.line),
        ...rangesBelow.map(r => r.start.line)
    ];
}

export async function updateActiveDecorations(
    activeEditor: TextEditor | undefined,
    symbols: SeparatorSymbol[],
    decorationType: TextEditorDecorationTypePair,
    cursorLine: number
): Promise<void> {
    if (!activeEditor) {
        return;
    }

    const emptyRanges: Range[] = [];
    activeEditor.setDecorations(decorationType.activeAbove, emptyRanges);
    activeEditor.setDecorations(decorationType.activeBelow, emptyRanges);

    if (cursorLine === -1) {
        return;
    }

    const separatorsConfig = workspace.getConfiguration("separators", activeEditor.document);
    const highlightActive = separatorsConfig.get<boolean>("highlightActiveSeparator", false);
    if (!highlightActive) {
        return;
    }

    const location = separatorsConfig.get<string>("location", Location.aboveTheSymbol);
    const indent = separatorsConfig.get<boolean>("indentSeparators", false);
    const minimumLineCount = separatorsConfig.get<number>("minimumLineCount", 0);

    // Find the innermost symbol containing the cursor
    let activeSymbol: SeparatorSymbol | undefined;
    let activeSymbolIndex = -1;
    let smallestRange = Infinity;

    for (let i = 0; i < symbols.length; i++) {
        const symbol = symbols[i];
        if (cursorLine >= symbol.startLine && cursorLine <= symbol.endLine) {
            const range = symbol.endLine - symbol.startLine;
            if (range < smallestRange) {
                smallestRange = range;
                activeSymbol = symbol;
                activeSymbolIndex = i;
            }
        }
    }

    if (!activeSymbol || !symbolHasAtLeastNLines(activeSymbol, minimumLineCount)) {
        return;
    }

    const activeRangesAbove: Range[] = [];
    const activeRangesBelow: Range[] = [];

    if (shouldHaveSeparatorAbove(location)) {
        const elementAbove = activeSymbolIndex === 0 ? undefined : symbols[activeSymbolIndex - 1];
        const topLine = await shiftTopLineAboveComment(activeEditor, activeSymbol, elementAbove);
        activeRangesAbove.push(separatorRange(activeEditor, topLine, indent));
    }

    if (shouldHaveSeparatorBelow(location)) {
        activeRangesBelow.push(separatorRange(activeEditor, activeSymbol.endLine, indent));
    }

    activeEditor.setDecorations(decorationType.activeAbove, activeRangesAbove);
    activeEditor.setDecorations(decorationType.activeBelow, activeRangesBelow);
}
