// File role: Provides runtime reporting support for local Playwright execution.

'use strict';
const fs = require('node:fs');
const path = require('node:path');
// Only explicit order/load mappings and redacted failure messages leave the runner.
class LocalReporter {
  constructor() { this.tests = 0; this.errors = []; this.summary = []; this.pending = ''; this.lines = 0; }
  printsToStdio() { return false; }
  redact(value) {
    let text = String(value || '').replace(/\u001b\[[0-9;]*m/g, '');
    for (const secret of [process.env.JDE_PASSWORD, process.env.JDE_USER_ID].filter(Boolean).sort((a,b) => b.length-a.length)) text = text.split(secret).join('[redacted]');
    return text.replace(/\u001b\[[0-9;]*m/g, '').slice(0, 6000);
  }
  onError(error) { this.errors.push(this.redact(error.message)); }
  // Assemble whole lines before redaction so a credential split across chunks cannot leak.
  onStdOut(chunk) { this.activity(chunk); }
  onStdErr(chunk) { this.activity(chunk); }
  activity(chunk) {
    this.pending += chunk.toString();
    const lines = this.pending.split(/\r?\n/);
    this.pending = lines.pop();
    for (const line of lines) this.emit_line(line);
    if (this.pending.length > 65536) this.pending = '[Oversized log line omitted]';
  }
  emit_line(line) {
    if (!line.trim() || this.lines++ >= 10000) return;
    const progress = /^\[Desktop process\] (\d+)$/.exec(line.trim());
    if (progress) { process.stdout.write(JSON.stringify({ current_process: Number(progress[1]) }) + '\n'); return; }
    if (line.startsWith('[Desktop result] ')) {
      try {
        const entry = JSON.parse(line.slice('[Desktop result] '.length));
        if (['test_no','order_number','load_number'].every(key => typeof entry[key] === 'string' && /^[0-9]*$/.test(entry[key]))) {
          const summary = Object.fromEntries(['test_no','order_number','load_number'].map(key => [key, entry[key].slice(0,128)]));
          process.stdout.write(JSON.stringify({ summary }) + '\n');
          return;
        }
      } catch { /* Malformed result lines remain ordinary redacted activity. */ }
    }
    const message = this.redact(line).replace(/(password|authorization|cookie|token)\s*[:=]\s*\S+/gi, '$1=[redacted]');
    process.stdout.write(JSON.stringify({ activity: message.slice(0, 2000) }) + '\n');
  }
  onTestEnd(test, result) {
    this.tests++;
    for (const error of result.errors) this.errors.push(this.redact(error.message));
    const attachment = result.attachments.find(entry => entry.name === 'workflow-order-load-summary');
    if (attachment) {
      const entries = JSON.parse(attachment.body ? attachment.body.toString('utf8') : fs.readFileSync(attachment.path, 'utf8'));
      this.summary = entries.map(entry => Object.fromEntries(['test_no','order_number','load_number'].map(key => [key, String(entry[key] || '').slice(0,128)])));
    }
  }
  onEnd(result) {
    this.emit_line(this.pending);
    const output = process.env.OTC48_DESKTOP_OUTPUT;
    fs.mkdirSync(output, { recursive: true });
    fs.writeFileSync(path.join(output, 'execution_summary.json'), JSON.stringify({ success: result.status === 'passed' && this.tests === 1, summary: this.summary, errors: this.errors }));
  }
}
module.exports = LocalReporter;
