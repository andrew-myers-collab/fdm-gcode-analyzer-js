'use strict';
const { analyze, splitLines } = require('../lib/cli');
const { defaultConfig } = require('../lib/machine');

// Analyze G-code text with optional config overrides.
const check = (text, over = {}) => analyze(splitLines(text), { ...defaultConfig(), ...over });
const ids = (a) => a.findings.map((f) => f.id);

module.exports = { check, ids };
