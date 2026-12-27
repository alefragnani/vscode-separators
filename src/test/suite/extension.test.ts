import * as assert from 'assert';

// You can import and use all API from the 'vscode' module
// as well as import your extension to test it
import * as vscode from 'vscode';
import { createTextEditorDecoration, updateActiveDecorations, updateDecorationsInActiveEditor } from "../../decoration";

const timeout = async (ms = 200) => new Promise(resolve => setTimeout(resolve, ms));

suite('Extension Test Suite', () => {
	let extension: vscode.Extension<any>;
	vscode.window.showInformationMessage('Start all tests.');

	suiteSetup(() => {
		extension = vscode.extensions.getExtension('alefragnani.separators') as vscode.Extension<any>;
	});

	test('Sample test', () => {
		assert.strictEqual(-1, [1, 2, 3].indexOf(5));
		assert.strictEqual(-1, [1, 2, 3].indexOf(0));
	});

	test('Activation test', async () => {
		await extension.activate();
		assert.strictEqual(extension.isActive, true);
	});

    test("aligns regular and active separators with indented code when enabled", async () => {
        const document = await vscode.workspace.openTextDocument({ content: "class A {\n    a() {\n\t}\n}" });
        const config = vscode.workspace.getConfiguration("separators");
        const settings = ["indentSeparators", "highlightActiveSeparator", "location"];
        const original = settings.map(key => config.inspect(key)?.globalValue);
        const recorded = new Map<vscode.TextEditorDecorationType, vscode.Range[]>();
        const editor = {
            document,
            setDecorations(type: vscode.TextEditorDecorationType, ranges: vscode.Range[]) {
                recorded.set(type, ranges);
            }
        } as vscode.TextEditor;
        const symbols = [{ name: "methods", startLine: 1, endLine: 2 }];
        try {
            await config.update("highlightActiveSeparator", true, true);
            await config.update("location", "surroundingTheSymbol", true);
            for (const indent of [false, true]) {
                await config.update("indentSeparators", indent, true);
                const types = createTextEditorDecoration("methods");
                try {
                    const lines = await updateDecorationsInActiveEditor(editor, symbols, types);
                    await updateActiveDecorations(editor, symbols, types, 1);
                    assert.deepStrictEqual(lines, [1, 2]);
                    for (const type of [types.above, types.activeAbove]) {
                        assert.strictEqual(recorded.get(type)[0].start.character, indent ? 4 : 0);
                    }
                    for (const type of [types.below, types.activeBelow]) {
                        assert.strictEqual(recorded.get(type)[0].start.character, indent ? 1 : 0);
                    }
                } finally {
                    Object.values(types).forEach(type => type.dispose());
                }
            }
        } finally {
            for (const [index, key] of settings.entries()) {
                await config.update(key, original[index], true);
            }
        }
    });

	test('Extension loads in VSCode and is active', async () => {
		await timeout(1500);
		assert.strictEqual(extension.isActive, true);
    });
});
