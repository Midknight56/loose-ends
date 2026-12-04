// Print what the browser's Twee reader makes of a file, as JSON. Used by tests/test_twee_js.py.
import fs from 'node:fs';
import { parse, storyRows } from '../public/twee.js';

const story = parse(fs.readFileSync(process.argv[2], 'utf8'));
process.stdout.write(JSON.stringify({ title: story.title, start: story.start, unread: story.unreadNames, rows: storyRows(story) }));
