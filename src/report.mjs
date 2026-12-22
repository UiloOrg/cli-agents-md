const cleanDiagnostic = (item) => {
  const diagnostic = {
    code: item.code,
    severity: item.severity,
    message: item.message,
  };
  if (item.path) diagnostic.path = item.path;
  if (typeof item.line === 'number') diagnostic.line = item.line;
  if (item.fixable) diagnostic.fixable = true;
  return diagnostic;
};

const cleanFix = (fix) => ({
  code: fix.code,
  path: fix.path,
  action: fix.action,
});

export const createReportDocument = ({ command, result, fixes = [], dryRun = false }) => {
  const diagnostics = result.diagnostics.map(cleanDiagnostic);
  const errors = diagnostics.filter((item) => item.severity === 'error').length;
  const warnings = diagnostics.filter((item) => item.severity === 'warning').length;
  const summary = { errors, warnings, fixes: fixes.length };
  const pending = dryRun && command === 'build' && fixes.length > 0;
  const document = {
    schemaVersion: 1,
    command,
    ok: errors === 0 && !pending,
    facets: result.facets,
  };
  if (dryRun) document.dryRun = true;
  document.summary = summary;
  document.diagnostics = diagnostics;
  if (command === 'build' || command === 'fix') document.fixes = fixes.map(cleanFix);
  return document;
};

const checkSummaryText = ({ document, result, i18n }) => {
  const { errors, warnings } = document.summary;
  if (document.facets.length === 1 && warnings === 0) {
    if (document.facets[0] === 'i18n') {
      const key = document.ok ? 'cli.rules.i18nPassed' : 'cli.rules.i18nFailed';
      return i18n.format(key, { count: document.ok ? (result.stats.i18n ?? 0) : errors });
    }
    if (document.facets[0] === 'sub-components') {
      const key = document.ok ? 'cli.rules.subPassed' : 'cli.rules.subFailed';
      return i18n.format(key, {
        count: document.ok ? (result.stats['sub-components'] ?? 0) : errors,
      });
    }
  }
  if (document.ok) return i18n.format('cli.rules.checkPassed');
  return i18n.format('cli.rules.summary', {
    title: i18n.format('cli.rules.checkTitle'),
    status: i18n.format('cli.rules.failed'),
    failures: errors,
    warnings,
  });
};

const buildSummaryText = ({ document, i18n }) => {
  if (document.ok) return i18n.format('cli.rules.buildPassed');
  if (document.dryRun && document.summary.errors === 0) {
    return i18n.format('cli.rules.buildPending', { fixes: document.summary.fixes });
  }
  return i18n.format('cli.rules.summaryWithFixes', {
    title: i18n.format('cli.rules.buildTitle'),
    status: i18n.format('cli.rules.failed'),
    failures: document.summary.errors,
    warnings: document.summary.warnings,
    fixes: document.summary.fixes,
  });
};

const fixSummaryText = ({ document, i18n }) => {
  if (document.ok) return i18n.format('cli.rules.fixPassed');
  return i18n.format('cli.rules.summaryWithFixes', {
    title: i18n.format('cli.rules.fixTitle'),
    status: i18n.format('cli.rules.failed'),
    failures: document.summary.errors,
    warnings: document.summary.warnings,
    fixes: document.summary.fixes,
  });
};

const writeFixActions = ({ document, fixes, i18n, stderr }) => {
  for (const fix of fixes) {
    const base = document.command === 'build' ? 'cli.rules.build' : 'cli.rules.fix';
    const key = `${base}${fix.action === 'update' ? 'Update' : 'Write'}`;
    const action = i18n.format(key, { file: fix.path });
    const line = document.dryRun ? i18n.format('cli.rules.dryRun', { action }) : action;
    stderr.write(`${line}\n`);
  }
};

export const writeHumanReport = ({
  document,
  result,
  fixes = [],
  i18n,
  stdout = process.stdout,
  stderr = process.stderr,
}) => {
  writeFixActions({ document, fixes, i18n, stderr });
  for (const diagnostic of document.diagnostics) stderr.write(`- ${diagnostic.message}\n`);
  let summary;
  if (document.command === 'build') summary = buildSummaryText({ document, i18n });
  else if (document.command === 'fix') summary = fixSummaryText({ document, i18n });
  else summary = checkSummaryText({ document, result, i18n });
  const target = document.ok ? stdout : stderr;
  target.write(`${summary}\n`);
};

export const writeJsonReport = (document, stdout = process.stdout) => {
  stdout.write(`${JSON.stringify(document, null, 2)}\n`);
};
