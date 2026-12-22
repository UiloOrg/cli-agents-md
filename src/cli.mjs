#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

import { Command, Option } from 'commander';

import { resolveFacets, runBuild, runCheck, UsageError } from './check-runner.mjs';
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

const rootOf = (opts, override) => path.resolve(override ?? opts.root ?? process.cwd());
const commonOptions = (opts) => ({
  state: opts.state,
  file: opts.file,
  noLocal: opts.local === false,
});

const finish = ({ command, result, fixes = [], dryRun = false }) => {
  const document = createReportDocument({ command, result, fixes, dryRun });
  if (isJson) {
    writeJsonReport(document);
  } else {
    writeHumanReport({ document, result, fixes, i18n });
  }
  process.exitCode = document.ok ? 0 : 1;
};

const warnDeprecated = (command, replacement) => {
  process.stderr.write(`${t('cli.rules.deprecated', { command, replacement })}\n`);
};

const runOfficialCheck = (options, command) => {
  const opts = command.optsWithGlobals();
  const result = runCheck({
    root: rootOf(opts),
    only: options.only,
    skip: options.skip,
    options: {
      ...commonOptions(opts),
      categories: options.categories ?? options.components,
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
      lenient: Boolean(options.lenient),
    },
  });
  finish({ command: 'build', result, fixes: result.fixes, dryRun });
};

const runLegacyFix = (options, command) => {
  const opts = command.optsWithGlobals();
  const root = rootOf(opts);
  warnDeprecated('fix', 'uilo-rules build');
  if (
    options.only !== undefined &&
    !resolveFacets({ root, only: options.only }).includes('agents')
  ) {
    const result = runCheck({
      root,
      only: options.only,
      options: {
        ...commonOptions(opts),
        workspace: Boolean(options.workspace),
        lenient: Boolean(options.lenient),
      },
      translate: t,
    });
    finish({ command: 'check', result });
    return;
  }
  const dryRun = Boolean(options.dryRun);
  const result = runBuild({
    root,
    options: {
      dryRun,
      workspace: Boolean(options.workspace),
      lenient: Boolean(options.lenient),
    },
  });
  finish({ command: 'build', result, fixes: result.fixes, dryRun });
};

const runLegacyValidate = (_options, command) => {
  const opts = command.optsWithGlobals();
  warnDeprecated('validate', 'uilo-rules check --only rules');
  const result = runCheck({
    root: rootOf(opts),
    only: 'rules',
    options: commonOptions(opts),
    translate: t,
  });
  finish({ command: 'check', result });
};

const runLegacyCheckRules = (_options, command) => {
  const opts = command.optsWithGlobals();
  warnDeprecated('check-rules', 'uilo-rules check --only rules');
  const result = runCheck({
    root: rootOf(opts),
    only: 'rules',
    options: commonOptions(opts),
    translate: t,
  });
  finish({ command: 'check', result });
};

const runLegacyIndex = (options, command) => {
  const opts = command.optsWithGlobals();
  const root = rootOf(opts);
  const runOptions = { ...commonOptions(opts), workspace: false };
  if (options.write) {
    warnDeprecated('index --write', 'uilo-rules build');
    const result = runBuild({ root, options: { workspace: false } });
    finish({ command: 'build', result, fixes: result.fixes });
    return;
  }
  warnDeprecated('index', 'uilo-rules check --only agents');
  const result = runCheck({ root, only: 'agents', options: runOptions, translate: t });
  finish({ command: 'check', result });
};

const runLegacyAgents = (options, command) => {
  const opts = command.optsWithGlobals();
  const root = rootOf(opts);
  const runOptions = {
    ...commonOptions(opts),
    workspace: true,
    lenient: Boolean(options.lenient) || Boolean(options.write),
    strict: Boolean(options.strict),
  };
  if (options.write) {
    const dryRun = Boolean(options.dryRun);
    warnDeprecated('agents --write', 'uilo-rules build --workspace');
    const result = runBuild({
      root,
      options: { workspace: true, dryRun, lenient: true },
    });
    finish({ command: 'build', result, fixes: result.fixes, dryRun });
    return;
  }
  warnDeprecated('agents', 'uilo-rules check --only agents');
  const result = runCheck({ root, only: 'agents', options: runOptions, translate: t });
  finish({ command: 'check', result });
};

const runLegacyI18n = (options, command) => {
  const opts = command.optsWithGlobals();
  warnDeprecated('check-i18n', 'uilo-rules check --only i18n');
  const result = runCheck({
    root: rootOf(opts, options.component),
    only: 'i18n',
    options: {
      ...commonOptions(opts),
      forceComponent: Boolean(options.component),
    },
    translate: t,
  });
  finish({ command: 'check', result });
};

const runLegacySubComponents = (options, command) => {
  const opts = command.optsWithGlobals();
  warnDeprecated('check-sub-components', 'uilo-rules check --only sub-components');
  const result = runCheck({
    root: rootOf(opts, options.component),
    only: 'sub-components',
    options: {
      ...commonOptions(opts),
      forceComponent: Boolean(options.component),
    },
    translate: t,
  });
  finish({ command: 'check', result });
};

const program = new Command();
program.exitOverride();

program
  .name('uilo-rules')
  .description(t('cli.rules.help.description'))
  .usage('[command] [options]')
  .version(pkg.version)
  .allowExcessArguments(false)
  .option('--root <dir>', t('cli.rules.help.root'))
  .option('--lang <locale>', t('cli.rules.help.lang'), 'en-US')
  .option('--json', t('cli.rules.help.json'))
  .option('--no-color', t('cli.rules.help.noColor'))
  .option('--no-local', t('cli.rules.help.noLocal'))
  .addOption(new Option('--state <dir>', t('cli.rules.help.state')).hideHelp())
  .configureHelp({ showGlobalOptions: true, sortSubcommands: true, sortOptions: true })
  .addHelpText('after', `\n${t('cli.rules.help.examples')}\n`);

program
  .command('build', { isDefault: true })
  .description(t('cli.rules.help.command.build'))
  .option('--dry-run', t('cli.rules.help.option.dryRun'))
  .option('--workspace', t('cli.rules.help.option.workspace'))
  .addOption(new Option('--lenient', t('cli.rules.help.option.lenient')).hideHelp())
  .allowExcessArguments(false)
  .action(runOfficialBuild);

program
  .command('check')
  .description(t('cli.rules.help.command.check'))
  .option('--only <facets>', t('cli.rules.help.option.only'))
  .option('--skip <facets>', t('cli.rules.help.option.skip'))
  .option('--categories <list>', t('cli.rules.help.option.categories'))
  .addOption(new Option('--components <list>', t('cli.rules.help.option.components')).hideHelp())
  .option('--strict', t('cli.rules.help.option.strict'))
  .option('--workspace', t('cli.rules.help.option.workspace'))
  .allowExcessArguments(false)
  .action(runOfficialCheck);

program
  .command('fix', { hidden: true })
  .description(t('cli.rules.help.command.fix'))
  .option('--dry-run', t('cli.rules.help.option.dryRun'))
  .option('--only <facets>', t('cli.rules.help.option.only'))
  .option('--workspace', t('cli.rules.help.option.workspace'))
  .addOption(new Option('--lenient', t('cli.rules.help.option.lenient')).hideHelp())
  .allowExcessArguments(false)
  .action(runLegacyFix);

program
  .command('validate', { hidden: true })
  .description(t('cli.rules.help.command.validate'))
  .allowExcessArguments(false)
  .action(runLegacyValidate);

program
  .command('check-rules', { hidden: true })
  .description(t('cli.rules.help.command.checkRules'))
  .allowExcessArguments(false)
  .action(runLegacyCheckRules);

program
  .command('index', { hidden: true })
  .description(t('cli.rules.help.command.index'))
  .option('--write', t('cli.rules.help.option.write'))
  .option('--check', t('cli.rules.help.option.check'))
  .allowExcessArguments(false)
  .action(runLegacyIndex);

program
  .command('agents', { hidden: true })
  .description(t('cli.rules.help.command.agents'))
  .option('--write', t('cli.rules.help.option.write'))
  .option('--check', t('cli.rules.help.option.check'))
  .option('--dry-run', t('cli.rules.help.option.dryRun'))
  .option('--strict', t('cli.rules.help.option.strict'))
  .option('--lenient', t('cli.rules.help.option.lenient'))
  .allowExcessArguments(false)
  .action(runLegacyAgents);

program
  .command('check-i18n', { hidden: true })
  .description(t('cli.rules.help.command.checkI18n'))
  .option('--component <dir>', t('cli.rules.help.component'))
  .allowExcessArguments(false)
  .action(runLegacyI18n);

program
  .command('check-sub-components', { hidden: true })
  .description(t('cli.rules.help.command.checkSubComponents'))
  .option('--component <dir>', t('cli.rules.help.component'))
  .allowExcessArguments(false)
  .action(runLegacySubComponents);

const main = async () => {
  try {
    await program.parseAsync(['node', 'uilo-rules', ...rawArgs]);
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
