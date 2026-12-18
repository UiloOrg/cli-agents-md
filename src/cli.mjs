#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

import { Command } from 'commander';

import { createRulesCli } from './cli-i18n.mjs';

const rawArgs = process.argv.slice(2);
const { i18n, reporter } = createRulesCli(rawArgs);
const t = (key, params) => i18n.format(key, params);

const hasUiloComponent = (dir) => {
  try {
    return Boolean(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).uilo?.name);
  } catch {
    return false;
  }
};

const rootOf = (opts) => path.resolve(opts.root || process.cwd());
const componentRootOf = (opts) => path.resolve(opts.component || opts.root || process.cwd());

const legacyArgs = (command, opts, extra = []) => {
  const argv = [command];
  if (opts.root) argv.push('--root', opts.root);
  if (opts.state) argv.push('--state', opts.state);
  if (opts.local === false) argv.push('--no-local');
  argv.push(...extra);
  return argv;
};

const runDefaultCheck = async (opts) => {
  const root = rootOf(opts);
  const categories = (opts.components || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const failures = [];

  const agents = path.join(root, 'AGENTS.md');
  if (!fs.existsSync(agents)) {
    failures.push('AGENTS.md 不存在');
  } else {
    const text = fs.readFileSync(agents, 'utf8');
    for (const match of text.matchAll(/`(docs\/agents\/[^`\s]+?\.md)`/g)) {
      if (match[1].includes('<')) continue;
      if (!fs.existsSync(path.join(root, match[1]))) {
        failures.push(`AGENTS.md 引用不存在：${match[1]}`);
      }
    }
  }

  if (!fs.existsSync(path.join(root, 'docs/agents/AGENTS.md'))) {
    failures.push('docs/agents/AGENTS.md 不存在（规则 submodule 未初始化？）');
  }

  const checkComponent = (dir, label) => {
    for (const required of ['AGENTS.md', 'tests']) {
      if (!fs.existsSync(path.join(dir, required))) {
        failures.push(`${label} 缺少 ${required}`);
      }
    }
    if (!fs.existsSync(path.join(dir, 'src/i18n/en-US.json'))) return;
    const examplesDir = path.join(dir, 'examples');
    if (!fs.existsSync(examplesDir)) return;
    for (const file of fs.readdirSync(examplesDir)) {
      if (!file.endsWith('.vue') || file.endsWith('.en-US.vue')) continue;
      const text = fs.readFileSync(path.join(examplesDir, file), 'utf8');
      if (!/[\u4e00-\u9fff]/.test(text)) continue;
      const english = file.replace(/\.vue$/, '.en-US.vue');
      if (!fs.existsSync(path.join(examplesDir, english))) {
        failures.push(`${label}/examples/${file} 含中文文案但缺少 ${english}`);
      }
    }
  };

  for (const category of categories) {
    const categoryDir = path.join(root, 'packages', category);
    if (!fs.existsSync(categoryDir)) continue;
    for (const entry of fs.readdirSync(categoryDir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        checkComponent(path.join(categoryDir, entry.name), `${category}/${entry.name}`);
      }
    }
  }

  if (hasUiloComponent(root)) {
    const { checkSubComponents } = await import('./sub-components.mjs');
    checkSubComponents({
      root,
      component: true,
      requireSpec: false,
      report: (message) => failures.push(message),
    });
    const { checkI18n } = await import('./i18n.mjs');
    checkI18n({
      root,
      component: true,
      report: (message) => failures.push(message),
    });
  }

  if (failures.length) {
    for (const failure of failures) console.error(`- ${failure}`);
    reporter.error('cli.rules.checkFailed', { count: failures.length });
    process.exit(1);
  }
  reporter.info('cli.rules.checkPassed');
};

const program = new Command();

program
  .name('uilo-rules')
  .description(t('cli.rules.help.description'))
  .option('-r, --root <dir>', t('cli.rules.help.root'))
  .option('-c, --component <dir>', t('cli.rules.help.component'))
  .option('-C, --components <list>', t('cli.rules.help.components'))
  .option('-s, --state <dir>', t('cli.rules.help.state'))
  .option('-N, --no-local', t('cli.rules.help.noLocal'))
  .option('-l, --lang <locale>', t('cli.rules.help.lang'))
  .option('-j, --json', t('cli.rules.help.json'));

program
  .command('index')
  .alias('i')
  .description(t('cli.rules.help.command.index'))
  .option('-w, --write', t('cli.rules.help.option.write'))
  .option('-c, --check', t('cli.rules.help.option.check'))
  .option('-f, --file <file>', t('cli.rules.help.option.file'))
  .action(async (options) => {
    const opts = { ...program.opts(), ...options };
    const { runRulesCommand } = await import('./index.mjs');
    const extra = [];
    if (options.write) extra.push('--write');
    if (options.check) extra.push('--check');
    if (options.file) extra.push('--file', options.file);
    process.exit(runRulesCommand('index', legacyArgs('index', opts, extra), rootOf(opts)));
  });

program
  .command('validate')
  .alias('v')
  .description(t('cli.rules.help.command.validate'))
  .action(async (options) => {
    const opts = { ...program.opts(), ...options };
    const { runRulesCommand } = await import('./index.mjs');
    process.exit(runRulesCommand('validate', legacyArgs('validate', opts), rootOf(opts)));
  });

program
  .command('check')
  .alias('c')
  .description(t('cli.rules.help.command.check'))
  .action(async (options) => {
    await runDefaultCheck({ ...program.opts(), ...options });
  });

program
  .command('agents')
  .alias('a')
  .description(t('cli.rules.help.command.agents'))
  .option('-w, --write', t('cli.rules.help.option.write'))
  .option('-c, --check', t('cli.rules.help.option.check'))
  .option('-n, --dry-run', t('cli.rules.help.option.dryRun'))
  .option('-s, --strict', t('cli.rules.help.option.strict'))
  .option('-e, --lenient', t('cli.rules.help.option.lenient'))
  .action(async (options) => {
    const opts = { ...program.opts(), ...options };
    const { runAgents } = await import('./agents.mjs');
    const mode = options.write ? 'write' : 'check';
    const result = runAgents({
      root: rootOf(opts),
      mode,
      dryRun: Boolean(options.dryRun),
      strict: Boolean(options.strict),
      lenient: Boolean(options.lenient) || mode === 'write',
    });
    if (options.dryRun) {
      for (const action of result.actions) reporter.info('cli.rules.dryRun', { action });
    }
    for (const warning of result.warnings) reporter.warn('cli.rules.warn', { message: warning });
    for (const failure of result.failures) reporter.error('cli.rules.fail', { message: failure });
    const label = mode === 'check' ? t('cli.rules.agentsCheck') : t('cli.rules.agentsWrite');
    reporter.info('cli.rules.summary', {
      title: label,
      status: result.failures.length === 0 ? t('cli.rules.passed') : t('cli.rules.failed'),
      failures: result.failures.length,
      warnings: result.warnings.length,
    });
    process.exit(result.failures.length === 0 ? 0 : 1);
  });

program
  .command('check-rules')
  .alias('cr')
  .description(t('cli.rules.help.command.checkRules'))
  .action(async (options) => {
    const opts = { ...program.opts(), ...options };
    const { runRulesCheck } = await import('./rules-check.mjs');
    const { failures, warnings } = runRulesCheck({ root: rootOf(opts) });
    for (const message of warnings) reporter.warn('cli.rules.warn', { message });
    for (const message of failures) reporter.error('cli.rules.fail', { message });
    reporter.info('cli.rules.summary', {
      title: t('cli.rules.rulesFiles'),
      status: failures.length === 0 ? t('cli.rules.passed') : t('cli.rules.failed'),
      failures: failures.length,
      warnings: warnings.length,
    });
    process.exit(failures.length === 0 ? 0 : 1);
  });

program
  .command('check-i18n')
  .alias('ci')
  .description(t('cli.rules.help.command.checkI18n'))
  .action(async (options) => {
    const opts = { ...program.opts(), ...options };
    const { checkI18n } = await import('./i18n.mjs');
    const componentMode = Boolean(opts.component);
    const componentRoot = componentRootOf(opts);
    const isComponent = componentMode || hasUiloComponent(componentRoot);
    const failures = [];
    const count = checkI18n({
      root: isComponent ? componentRoot : rootOf(opts),
      component: isComponent,
      report: (message) => failures.push(message),
    });
    if (failures.length) {
      for (const failure of failures) console.error(`- ${failure}`);
      reporter.error('cli.rules.i18nFailed', { count: failures.length });
      process.exit(1);
    }
    reporter.info('cli.rules.i18nPassed', { count });
    process.exit(0);
  });

program
  .command('check-sub-components')
  .alias('cs')
  .description(t('cli.rules.help.command.checkSubComponents'))
  .action(async (options) => {
    const opts = { ...program.opts(), ...options };
    const { checkSubComponents } = await import('./sub-components.mjs');
    const componentMode = Boolean(opts.component);
    const componentRoot = componentRootOf(opts);
    const isComponent = componentMode || hasUiloComponent(componentRoot);
    const failures = [];
    const count = checkSubComponents({
      root: isComponent ? componentRoot : rootOf(opts),
      component: isComponent,
      requireSpec: !isComponent,
      report: (message) => failures.push(message),
    });
    if (failures.length) {
      for (const failure of failures) console.error(`- ${failure}`);
      reporter.error('cli.rules.subFailed', { count: failures.length });
      process.exit(1);
    }
    reporter.info('cli.rules.subPassed', { count });
    process.exit(0);
  });

program.action(async (options) => {
  await runDefaultCheck({ ...program.opts(), ...options });
});

await program.parseAsync();
