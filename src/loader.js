const fs = require('fs');
const path = require('path');

// All .js files under dir, including subfolders (commands/fun/rps.js etc.)
function findJsFiles(dir) {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) return findJsFiles(fullPath);
        return entry.name.endsWith('.js') ? [fullPath] : [];
    });
}

/**
 * Loads every slash command under dir.
 * Files without `data.name` (empty files, WIP stubs) are skipped.
 * Throws on duplicate names, since Discord would silently keep only one.
 * @returns {Map<string, object>} command name -> command module
 */
function loadCommands(dir) {
    const commands = new Map();
    for (const file of findJsFiles(dir)) {
        const command = require(file);
        if (!command?.data?.name) continue;
        const name = command.data.name;
        if (commands.has(name)) {
            throw new Error(`Duplicate command name "${name}" in ${file} (already loaded from ${commands.get(name).filePath})`);
        }
        command.filePath = file;
        commands.set(name, command);
    }
    return commands;
}

/** Loads every event module under dir (must export `name` and `execute`). */
function loadEvents(dir) {
    return findJsFiles(dir)
        .map((file) => require(file))
        .filter((event) => event?.name && typeof event.execute === 'function');
}

module.exports = { findJsFiles, loadCommands, loadEvents };
