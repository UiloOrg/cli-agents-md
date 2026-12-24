#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

import { Command } from 'commander';

import { runBuild, runCheck, UsageError } from './check-runner.mjs';
import { createRulesCli } from './cli-i18n.mjs';
import { createReportDocument, writeHumanReport, writeJsonReport } from './report.mjs';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const rawArgs = process.argv.slice(2);

let i18n;
try {
  ({ i18n } = createRulesCli(rawArgs));
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exit(2);
}

const t = (key, params) => i18n.format(key, params);
const isJson = rawArgs.includes('--json');

const rootOf = (opts) => path.resolve(opts.root ?? process.cwd());

const finish = ({ command, result, fixes = [], dryRun = false }) => {
  const document = createReportDocument({ command, result, fixes, dryRun });
  if (isJson) {
    writeJsonReport(document);
  } else {
    writeHumanReport({ document, result, fixes, i18n });
  }
  process.exitCode = document.ok ? 0 : 1;
};

const runOfficialCheck = (options, command) => {
  const opts = command.optsWithGlobals();
  const result = runCheck({
    root: rootOf(opts),
    only: options.only,
    skip: options.skip,
    options: {
      categories: options.categories,
      strict: Boolean(options.strict),
      workspace: Boolean(options.workspace),
    },
    translate: t,
  });
  finish({ command: 'check', result });
};

const runOfficialBuild = (options, command) => {
  const opts = command.optsWithGlobals();
  const dryRun = Boolean(options.dryRun);
  const result = runBuild({
    root: rootOf(opts),
    options: {
      dryRun,
      workspace: Boolean(options.workspace),
    },
  });
  finish({ command: 'build', result, fixes: result.fixes, dryRun });
};

const program = new Command();
program.exitOverride();

program
  .name('uilo-agents-md')
  .description(t('cli.rules.help.description'))
  .usage('[command] [options]')
  .version(pkg.version)
  .allowExcessArguments(false)
  .option('--root <dir>', t('cli.rules.help.root'))
  .option('--lang <locale>', t('cli.rules.help.lang'), 'en-US')
  .option('--json', t('cli.rules.help.json'))
  .option('--no-color', t('cli.rules.help.noColor'))
  .configureHelp({ showGlobalOptions: true, sortSubcommands: true, sortOptions: true })
  .addHelpText('after', `\n${t('cli.rules.help.examples')}\n`);

program
  .command('build', { isDefault: true })
  .description(t('cli.rules.help.command.build'))
  .option('--dry-run', t('cli.rules.help.option.dryRun'))
  .option('--workspace', t('cli.rules.help.option.workspace'))
  .allowExcessArguments(false)
  .action(runOfficialBuild);

program
  .command('check')
  .description(t('cli.rules.help.command.check'))
  .option('--only <facets>', t('cli.rules.help.option.only'))
  .option('--skip <facets>', t('cli.rules.help.option.skip'))
  .option('--categories <list>', t('cli.rules.help.option.categories'))
  .option('--strict', t('cli.rules.help.option.strict'))
  .option('--workspace', t('cli.rules.help.option.workspace'))
  .allowExcessArguments(false)
  .action(runOfficialCheck);

const main = async () => {
  try {
    await program.parseAsync(['node', 'uilo-agents-md', ...rawArgs]);
  } catch (error) {
    if (error.code === 'commander.helpDisplayed' || error.code === 'commander.version') return;
    if (error instanceof UsageError) {
      process.stderr.write(`${error.message}\n`);
    } else if (!String(error.code).startsWith('commander.')) {
      process.stderr.write(`${error.message || String(error)}\n`);
    }
    process.exitCode = 2;
  }
};

await main();
