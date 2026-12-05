#!/usr/bin/env node
'use strict';
const { run } = require('../lib/cli');

const { code, out, err } = run(process.argv.slice(2));
process.stdout.write(out);
process.stderr.write(err);
process.exitCode = code;
