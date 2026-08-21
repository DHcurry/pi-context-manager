/**
 * Context Manager Extension - 重构版
 *
 * 架构：服务端只提供静态 HTML 骨架 + 数据 API，浏览器端 JS 动态渲染全部内容。
 * 彻底避免服务端模板字符串嵌套 JavaScript 导致的转义问题。
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createServer, type Server, type IncomingMessage, type ServerResponse } from "node:http";
import { CONFIG_DIR_NAME, type ExtensionAPI } from "@earendil-works/pi-coding-agent";

let lastPayload: any = null;
let server: Server | null = null;
let serverPort = 8765;

export default function (pi: ExtensionAPI) {
  console.log("[Context Manager] Loaded");

  function ensureDir(dir: string) {
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  }

  // 静态 HTML 骨架 - 不含任何数据，所有内容由浏览器 JS 动态渲染
  function generateHTML(): string {
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Context Manager</title>
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/jsoneditor/9.10.5/jsoneditor.min.css">
<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0d1117; color: #e6edf3; min-height: 100vh; }

.navbar { display: flex; align-items: center; padding: 0 1rem; height: 48px; background: #161b22; border-bottom: 1px solid #30363d; position: sticky; top: 0; z-index: 100; }
.nav-brand { font-weight: 600; font-size: .875rem; margin-right: 2rem; white-space: nowrap; }
.nav-tabs { display: flex; gap: .25rem; overflow-x: auto; flex: 1; scrollbar-width: thin; }
.nav-tab { padding: .5rem .75rem; background: transparent; border: none; color: #8b949e; font-size: .8125rem; cursor: pointer; border-radius: 6px; white-space: nowrap; transition: all .15s; flex-shrink: 0; }
.nav-tab:hover { color: #e6edf3; background: rgba(255,255,255,.05); }
.nav-tab.active { color: #e6edf3; background: #21262d; }
.nav-actions { display: flex; gap: .5rem; margin-left: 1rem; flex-shrink: 0; }

.btn { padding: .375rem .75rem; background: #21262d; color: #e6edf3; border: 1px solid #30363d; border-radius: 6px; font-size: .75rem; cursor: pointer; transition: all .15s; }
.btn:hover { background: #30363d; }
.btn-primary { background: #238636; border-color: #238636; }
.btn-primary:hover { background: #2ea043; }
.btn-danger { background: #da3633; border-color: #da3633; }
.btn-danger:hover { background: #f85149; }
.btn-back { padding: .375rem .75rem; background: #21262d; color: #e6edf3; border: 1px solid #30363d; border-radius: 6px; font-size: .75rem; cursor: pointer; }
.btn-back:hover { background: #30363d; }

.page { display: none; padding: 1.5rem; max-width: 1200px; margin: 0 auto; }
.page.active { display: block; }
.page-header { margin-bottom: 1.5rem; padding-bottom: 1rem; border-bottom: 1px solid #21262d; display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.page-title { font-size: 1.25rem; font-weight: 600; }
.page-desc { font-size: .8125rem; color: #8b949e; margin-top: .25rem; }

.params-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: .75rem; margin-bottom: 1.5rem; }
.param-card { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: .75rem; }
.param-label { font-size: .6875rem; color: #8b949e; text-transform: uppercase; margin-bottom: .25rem; }
.param-value { font-size: 1rem; font-weight: 600; font-family: monospace; }

.summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: .75rem; margin-bottom: 1.5rem; }
.summary-card { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: 1rem; display: flex; align-items: center; gap: 1rem; cursor: pointer; transition: all .15s; }
.summary-card:hover { border-color: #58a6ff; }
.summary-icon { font-size: 1.5rem; width: 40px; height: 40px; background: rgba(56,139,253,.1); border-radius: 8px; display: flex; align-items: center; justify-content: center; }
.summary-info { flex: 1; }
.summary-label { font-size: .8125rem; color: #8b949e; }
.summary-value { font-size: 1.125rem; font-weight: 600; }

.editor-container { background: #0d1117; border: 1px solid #30363d; border-radius: 8px; overflow: hidden; }
.text-editor { width: 100%; min-height: 400px; padding: 1rem; background: #0d1117; color: #e6edf3; border: none; font-family: 'SF Mono', Consolas, monospace; font-size: .8125rem; line-height: 1.6; resize: vertical; outline: none; }
.text-editor:focus { background: #161b22; }
#jsonEditorContainer { height: 500px; }

.message-card { background: #161b22; border: 1px solid #30363d; border-radius: 8px; margin-bottom: .75rem; overflow: hidden; }
.message-header { display: flex; align-items: center; gap: .5rem; padding: .5rem .75rem; background: #21262d; border-bottom: 1px solid #30363d; }
.role-badge { padding: .125rem .5rem; border-radius: 100px; font-size: .6875rem; font-weight: 600; }
.role-user { background: rgba(56,139,253,.2); color: #58a6ff; }
.role-assistant { background: rgba(63,185,80,.2); color: #3fb950; }
.role-tool { background: rgba(210,153,34,.2); color: #d29922; }
.message-index { margin-left: auto; font-size: .6875rem; color: #8b949e; }
.message-content { padding: .75rem; font-family: 'SF Mono', Consolas, monospace; font-size: .75rem; line-height: 1.6; white-space: pre-wrap; max-height: 200px; overflow-y: auto; }

.tools-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: .75rem; }
.tool-card { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: .75rem; }
.tool-name { font-weight: 600; margin-bottom: .25rem; color: #58a6ff; }
.tool-desc { font-size: .75rem; color: #8b949e; }

.status { padding: .75rem; border-radius: 6px; display: none; font-size: .8125rem; position: fixed; bottom: 1rem; right: 1rem; z-index: 1000; max-width: 400px; }
.status.show { display: block; }
.status.success { background: rgba(63,185,80,.95); color: #fff; }
.status.error { background: rgba(248,81,73,.95); color: #fff; }
.status.info { background: rgba(56,139,253,.95); color: #fff; }

.loading { display: flex; align-items: center; justify-content: center; height: 50vh; color: #8b949e; font-size: 1.125rem; }
.empty { text-align: center; padding: 3rem; color: #8b949e; }

/* JSON 结构树 */
.tree-wrap { background: #0d1117; border: 1px solid #30363d; border-radius: 8px; padding: 1rem 0.5rem; overflow-x: auto; }
.tree-root-label { font-size: .6875rem; color: #8b949e; text-transform: uppercase; letter-spacing: .08em; padding: .25rem .5rem .75rem; border-bottom: 1px solid #21262d; margin-bottom: .5rem; }
.t-node { display: flex; align-items: center; gap: .375rem; padding: .2rem .5rem; border-radius: 4px; cursor: default; line-height: 1.5; white-space: nowrap; }
.t-node:hover { background: rgba(255,255,255,.04); }
.t-toggle { color: #8b949e; cursor: pointer; width: 14px; font-size: .75rem; user-select: none; flex-shrink: 0; }
.t-toggle:hover { color: #e6edf3; }
.t-icon { font-size: .75rem; width: 18px; text-align: center; flex-shrink: 0; }
.t-icon-object { color: #79c0ff; }
.t-icon-array { color: #d2a8ff; }
.t-icon-string { color: #a5d6ff; }
.t-icon-number { color: #f0883e; }
.t-icon-boolean { color: #ff7b72; }
.t-icon-null { color: #8b949e; }
.t-key { color: #e6edf3; font-size: .8125rem; font-family: 'SF Mono', Consolas, monospace; }
.t-badge { color: #8b949e; font-size: .75rem; font-family: 'SF Mono', Consolas, monospace; margin-left: .25rem; }
.t-value { color: #e6edf3; font-size: .8125rem; font-family: 'SF Mono', Consolas, monospace; cursor: text; padding: .1rem .375rem; border-radius: 4px; border: 1px solid transparent; max-width: 60vw; overflow: hidden; text-overflow: ellipsis; }
.t-value:hover { background: rgba(56,139,253,.12); border-color: rgba(56,139,253,.3); }
.t-val-string { color: #a5d6ff; }
.t-val-number { color: #f0883e; }
.t-val-boolean { color: #ff7b72; }
.t-val-null { color: #8b949e; font-style: italic; }
.t-children { border-left: 1px solid #21262d; margin-left: 14px; padding-left: 4px; }
.modified .t-key { color: #ffd549; }
.modified .t-value { color: #ffd549; border-color: rgba(255,213,73,.4); }
.t-edit-input { background: #0d1117; color: #ffd549; border: 1px solid #58a6ff; border-radius: 4px; font-family: 'SF Mono', Consolas, monospace; font-size: .8125rem; padding: .1rem .375rem; outline: none; width: auto; min-width: 120px; }

/* 章节卡片 */
.sections-list { display: flex; flex-direction: column; gap: .75rem; }
.section-card { background: #161b22; border: 1px solid #30363d; border-radius: 8px; overflow: hidden; }
.section-card-head { display: flex; align-items: center; justify-content: space-between; padding: .5rem .75rem; background: #21262d; border-bottom: 1px solid #30363d; }
.section-card-name { font-weight: 600; font-size: .8125rem; }
.section-card-meta { font-size: .6875rem; color: #8b949e; }
.section-editor { width: 100%; min-height: 120px; padding: .75rem; background: #0d1117; color: #e6edf3; border: none; font-family: 'SF Mono', Consolas, monospace; font-size: .75rem; line-height: 1.6; resize: vertical; outline: none; }
.section-editor:focus { background: #161b22; }
.page-actions { display: flex; gap: .5rem; }

/* Blueprint 图形化视图 */
.blueprint-layout { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
@media (max-width: 900px) { .blueprint-layout { grid-template-columns: 1fr; } }
.blueprint-chart { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: .5rem; min-height: 420px; }
.blueprint-detail { background: #161b22; border: 1px solid #30363d; border-radius: 8px; padding: 1rem; min-height: 420px; overflow-y: auto; }
.blueprint-detail h3 { font-size: .9375rem; margin-bottom: .75rem; color: #e6edf3; }
.bp-item { padding: .5rem .625rem; border-radius: 6px; background: #0d1117; margin-bottom: .375rem; font-size: .8125rem; border: 1px solid #21262d; }
.bp-item:hover { border-color: #58a6ff; }
.bp-item-name { font-weight: 600; color: #79c0ff; }
.bp-item-desc { color: #8b949e; font-size: .75rem; margin-top: .125rem; }
.bp-key { color: #d2a8ff; font-weight: 600; }
.bp-val { color: #e6edf3; }
.bp-note { color: #8b949e; font-size: .75rem; font-style: italic; }
.bp-loc { font-size: .6875rem; color: #8b949e; word-break: break-all; }
.bp-source { display: inline-block; padding: .125rem .5rem; background: rgba(210,168,255,.15); color: #d2a8ff; border-radius: 100px; font-size: .6875rem; margin-bottom: .5rem; }
.bp-source-inline { display: inline-block; padding: 0 .375rem; background: rgba(210,168,255,.12); color: #d2a8ff; border-radius: 4px; font-size: .625rem; margin-left: .375rem; }
.bp-params { margin-top: .5rem; padding: .5rem .625rem; background: #0d1117; border-radius: 6px; border: 1px solid #21262d; font-size: .8125rem; }
.bp-param { padding: .375rem .5rem; border-bottom: 1px solid #21262d; font-size: .75rem; }
.bp-param:last-child { border-bottom: none; }
.bp-param-name { color: #79c0ff; font-weight: 600; font-family: 'SF Mono', Consolas, monospace; }
.bp-param-type { color: #8b949e; margin-left: .5rem; font-size: .6875rem; }
.bp-param-desc { color: #8b949e; font-size: .6875rem; margin-top: .125rem; }
.bp-param-enum { color: #f0883e; font-size: .6875rem; }
.bp-guideline { font-size: .75rem; color: #e6edf3; }
</style>
</head>
<body>
<nav class="navbar">
  <div class="nav-brand">Context Manager</div>
  <div class="nav-tabs" id="navTabs"></div>
  <div class="nav-actions">
    <button class="btn btn-primary" id="btnSave">Save</button>
    <button class="btn btn-danger" id="btnClose">Close</button>
  </div>
</nav>

<div id="content"></div>
<div id="status" class="status"></div>

<script src="https://cdnjs.cloudflare.com/ajax/libs/jsoneditor/9.10.5/jsoneditor.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/echarts@5.5.0/dist/echarts.min.js"></script>
<script>
(function() {
  'use strict';

  var state = {
    payload: null,
    meta: { packages: [], agentDir: '', homeDir: '' },
    modified: {},
    jsonEditor: null,
    blueprintChart: null
  };

  function getType(v) {
    if (v === null) return 'null';
    if (Array.isArray(v)) return 'array';
    var t = typeof v;
    if (t === 'object') return 'object';
    return t;
  }

  function preview(v) {
    var t = getType(v);
    if (t === 'object') return '{} ' + Object.keys(v).length + ' keys';
    if (t === 'array') return '[] ' + v.length + ' items';
    if (t === 'string') return '"' + v + '"';
    return String(v);
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // ============ 溯源 ============
  // 工具名 → 来源扩展
  function mapToolSource(name) {
    var n = String(name || '');
    if (n === 'read' || n === 'bash' || n === 'edit' || n === 'write' || n === 'grep' || n === 'find' || n === 'ls') return { label: 'Pi 核心', short: 'core' };
    if (n === 'web_search' || n === 'source_check' || n === 'fetch_content' || n === 'get_search_content') return { label: 'Pi 核心', short: 'core' };
    if (n === 'ctx_execute' || n === 'ctx_execute_file' || n === 'ctx_index' || n === 'ctx_search' || n === 'ctx_stats' || n === 'ctx_doctor' || n === 'ctx_upgrade' || n === 'ctx_purge' || n === 'ctx_batch_execute' || n === 'ctx_fetch_and_index' || n === 'ctx_insight') return { label: 'context-mode', short: 'ctx' };
    if (n === 'memory_add' || n === 'memory_search' || n === 'memory_replace' || n === 'memory_remove' || n === 'session_search') return { label: 'pi-hermes-memory', short: 'memory' };
    if (n === 'skill_manage') return { label: 'pi-hermes-memory', short: 'memory' };
    if (n === 'wiki_bootstrap' || n === 'wiki_capture_source' || n === 'wiki_ingest' || n === 'wiki_ensure_page' || n === 'wiki_search' || n === 'wiki_lint' || n === 'wiki_status' || n === 'wiki_rebuild_meta' || n === 'wiki_reindex_embeddings' || n === 'wiki_log_event' || n === 'wiki_watch' || n === 'wiki_recall' || n === 'wiki_retro' || n === 'wiki_observe') return { label: '@zosmaai/pi-llm-wiki', short: 'wiki' };
    if (n.startsWith('qq_') || n === 'send_qq') return { label: 'pi-qq-integration', short: 'qq' };
    if (n.startsWith('task_') || n === 'task_create' || n === 'task_list' || n === 'task_get' || n === 'task_claim' || n === 'task_update' || n === 'task_delete' || n === 'task_heartbeat') return { label: '@trevonistrevon/pi-loop', short: 'tasks' };
    if (n.startsWith('monitor_') || n === 'monitor_create' || n === 'monitor_list' || n === 'monitor_update' || n === 'monitor_stop') return { label: '@trevonistrevon/pi-loop', short: 'monitor' };
    if (n.startsWith('loop_') || n === 'loop_create' || n === 'loop_list' || n === 'loop_update' || n === 'loop_delete') return { label: '@trevonistrevon/pi-loop', short: 'loop' };
    if (n.startsWith('workflow_')) return { label: '@trevonistrevon/pi-loop', short: 'wf' };
    if (n.startsWith('deepseek') || n.includes('cache')) return { label: '@rohaquinlop/pi-deepseek-cache', short: 'cache' };
    return { label: '自定义/其他', short: 'custom' };
  }

  // skill 路径 → 来源
  function mapSkillSource(location) {
    var loc = String(location || '');
    var home = state.meta.homeDir || '';
    var agent = state.meta.agentDir || (home + '/.pi/agent');
    if (loc.indexOf('/node_modules/@zosmaai/pi-llm-wiki/') !== -1) return { label: '@zosmaai/pi-llm-wiki', short: 'wiki' };
    if (loc.indexOf('/node_modules/context-mode/') !== -1) return { label: 'context-mode', short: 'ctx' };
    if (loc.indexOf('/node_modules/') !== -1) return { label: 'npm 包', short: 'npm' };
    if (loc.indexOf(agent + '/skills/') !== -1) return { label: '全局技能', short: 'global' };
    if (loc.indexOf('/pi-hermes-memory/skills/') !== -1) return { label: 'pi-hermes-memory', short: 'memory' };
    if (loc.indexOf('.agents/skills/') !== -1) return { label: '全局技能', short: 'global' };
    if (loc.indexOf('.pi/skills/') !== -1 || loc.indexOf('skills/' + 'jianying') !== -1) return { label: '用户技能', short: 'user' };
    return { label: '其他', short: 'other' };
  }

  // ============ 解析 ============
  function getDevPrompt() {
    var dev = (state.payload.messages || []).find(function(m) { return m.role === 'developer' || m.role === 'system'; });
    if (!dev) return '';
    return typeof dev.content === 'string' ? dev.content : JSON.stringify(dev.content, null, 2);
  }

  function parseSections(text) {
    var sections = {};
    var lines = String(text || '').split('\\n');
    var key = 'other';
    var content = [];
    var patterns = [
      { k: 'available_tools', r: /^Available tools:/i },
      { k: 'guidelines', r: /^Guidelines:/i },
      { k: 'skills', r: /^The following skills/i },
      { k: 'memory', r: /^(Memory write targets|Accepted memory categories|Memory-policy):/i },
      { k: 'procedural_skills', r: /^Procedural skills:/i },
      { k: 'search_guidance', r: /^Search guidance:/i },
      { k: 'context_mode', r: /^Current working directory:/i },
      { k: 'memory_policy', r: /^<memory-policy>/i },
      { k: 'available_memory_tools', r: /^<available-memory-tools>/i }
    ];
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var t = line.trim();
      if (t === '') { content.push(line); continue; }
      var matched = false;
      for (var j = 0; j < patterns.length; j++) {
        if (patterns[j].r.test(t)) {
          if (content.length) sections[key] = (sections[key] || '') + content.join('\\n') + '\\n';
          key = patterns[j].k; content = [line]; matched = true; break;
        }
      }
      if (!matched) content.push(line);
    }
    if (content.length) sections[key] = (sections[key] || '') + content.join('\\n');
    return sections;
  }

  // 解析 Skills XML
  function parseSkillsXml(xmlText) {
    var skills = [];
    var regex = /<skill>([\\s\\S]*?)<\\/skill>/g;
    var m;
    while ((m = regex.exec(xmlText)) !== null) {
      var block = m[1];
      var nameM = block.match(/<name>([^<]*)<\\/name>/);
      var descM = block.match(/<description>([^<]*)<\\/description>/);
      var locM = block.match(/<location>([^<]*)<\\/location>/);
      var disabled = /<disable-model-invocation>true/.test(block);
      skills.push({
        name: nameM ? nameM[1] : 'unknown',
        description: descM ? descM[1] : '',
        location: locM ? locM[1] : '',
        disabled: disabled
      });
    }
    return skills;
  }

  // 解析 Tools 参数（JSON schema）
  function parseToolParams(tool) {
    var params = tool.parameters || (tool.function && tool.function.parameters) || null;
    if (!params || !params.properties) return [];
    var props = params.properties;
    var required = params.required || [];
    return Object.keys(props).map(function(k) {
      var p = props[k];
      return {
        name: k,
        type: p.type || 'any',
        required: required.indexOf(k) !== -1,
        description: p.description || '',
        enum: p.enum || null
      };
    });
  }

  // ============ Blueprint 检测（细分版） ============
  function detectBlueprint() {
    var p = state.payload;
    var devText = getDevPrompt();
    var sections = parseSections(devText);
    var blueprint = { name: 'Agent Context', children: [] };

    // Model 细分
    var modelChildren = [];
    if (p.model) modelChildren.push({ name: 'id: ' + p.model, value: 1, component: 'model' });
    if (p.provider) modelChildren.push({ name: 'provider: ' + p.provider, value: 1 });
    if (p.max_completion_tokens) modelChildren.push({ name: 'maxTokens: ' + p.max_completion_tokens, value: 1 });
    if (p.temperature !== undefined) modelChildren.push({ name: 'temperature: ' + p.temperature, value: 1 });
    if (p.reasoning_effort) modelChildren.push({ name: 'reasoning: ' + p.reasoning_effort, value: 1 });
    if (p.thinking) modelChildren.push({ name: 'thinking: on', value: 1 });
    if (p.stream !== undefined) modelChildren.push({ name: 'stream: ' + p.stream, value: 1 });
    if (modelChildren.length) blueprint.children.push({ name: 'Model', children: modelChildren, component: 'model' });

    // Messages 细分到每条
    var msgs = p.messages || [];
    var roleCount = {};
    msgs.forEach(function(m) { roleCount[m.role] = (roleCount[m.role] || 0) + 1; });
    var msgChildren = Object.keys(roleCount).map(function(r) {
      return { name: r + ' × ' + roleCount[r], value: roleCount[r], role: r, count: roleCount[r] };
    });
    if (msgChildren.length) blueprint.children.push({ name: 'Messages (' + msgs.length + ')', children: msgChildren, component: 'messages' });

    // Tools 细分到每个工具
    var tools = p.tools || [];
    if (tools.length) {
      var toolChildren = tools.map(function(t) {
        var name = t.name || (t.function && t.function.name) || 'unknown';
        var src = mapToolSource(name);
        return { name: name, value: 1, component: 'tool', toolName: name, toolIndex: tools.indexOf(t), source: src };
      });
      blueprint.children.push({ name: 'Tools (' + tools.length + ')', children: toolChildren, component: 'tools' });
    }

    // Guidelines
    if (sections.guidelines) {
      var gCount = (sections.guidelines.match(/^\\-/gm) || []).length;
      blueprint.children.push({ name: 'Guidelines (' + gCount + ')', value: sections.guidelines.length, component: 'guidelines', raw: sections.guidelines });
    }

    // Skills 细分到每个技能
    if (sections.skills) {
      var skills = parseSkillsXml(sections.skills);
      var skillChildren = skills.map(function(s) {
        var src = mapSkillSource(s.location);
        return { name: s.name, value: 1, component: 'skill', skillIndex: skills.indexOf(s), source: src };
      });
      if (skillChildren.length) blueprint.children.push({ name: 'Skills (' + skillChildren.length + ')', children: skillChildren, component: 'skills' });
      else blueprint.children.push({ name: 'Skills', value: sections.skills.length, component: 'skills', raw: sections.skills });
    }

    // Memory
    if (sections.memory || sections.memory_policy || sections.available_memory_tools) {
      var memLen = (sections.memory || '') + (sections.memory_policy || '') + (sections.available_memory_tools || '');
      blueprint.children.push({ name: 'Memory', value: memLen.length, component: 'memory', raw: memLen });
    }

    // Persona
    var devLines = devText.split('\\n');
    if (devLines[0]) blueprint.children.push({ name: 'Persona', value: devLines[0].length, component: 'persona', raw: devLines[0] });

    // 其他顶层字段
    var known = ['model', 'messages', 'tools', 'max_completion_tokens', 'temperature', 'reasoning_effort', 'thinking', 'stream', 'stream_options', 'store'];
    var otherKeys = Object.keys(p).filter(function(k) { return known.indexOf(k) === -1; });
    if (otherKeys.length) blueprint.children.push({ name: 'Other (' + otherKeys.length + ')', value: otherKeys.length, component: 'other', keys: otherKeys });

    return blueprint;
  }

  // ============ Blueprint 渲染 ============
  function renderBlueprint() {
    return '<div class="page" id="page-blueprint">' +
      '<div class="page-header"><div><div class="page-title">Agent Blueprint</div><div class="page-desc">通用结构可视化 - 点击节点查看详情并编辑，来源徽标标注各组件出处</div></div></div>' +
      '<div class="blueprint-layout">' +
      '<div class="blueprint-chart" id="blueprintChart"></div>' +
      '<div class="blueprint-detail" id="blueprintDetail"><h3>点击左侧节点查看详情</h3><p class="bp-note">Model / Messages / Tools / Skills / Memory / Persona 等通用组件，徽标显示来源扩展</p></div>' +
      '</div></div>';
  }

  function initBlueprint() {
    var el = document.getElementById('blueprintChart');
    if (!el || typeof echarts === 'undefined') {
      document.getElementById('blueprintDetail').innerHTML = '<h3>ECharts 加载失败</h3>';
      return;
    }
    var bp = detectBlueprint();
    state.blueprintChart = echarts.init(el);
    state.blueprintChart.setOption({
      tooltip: { trigger: 'item', triggerOn: 'mousemove', backgroundColor: '#21262d', borderColor: '#30363d', textStyle: { color: '#e6edf3', fontSize: 12 } },
      series: [{
        type: 'tree', data: [bp], top: '3%', left: '3%', bottom: '3%', right: '22%',
        symbol: 'circle', symbolSize: 7, initialTreeDepth: 3, orient: 'LR', expandAndCollapse: true,
        label: { position: 'left', verticalAlign: 'middle', align: 'right', fontSize: 12, color: '#e6edf3', formatter: function(params) { return params.name; } },
        leaves: { label: { position: 'right', verticalAlign: 'middle', align: 'left', fontSize: 11, color: '#8b949e' } },
        emphasis: { focus: 'descendant' },
        lineStyle: { color: '#30363d', width: 1 },
        itemStyle: { color: '#58a6ff', borderColor: '#161b22', borderWidth: 1 }
      }]
    });
    state.blueprintChart.on('click', function(params) {
      if (params.data && params.data.component) showBlueprintDetail(params.data);
    });
  }

  function showBlueprintDetail(data) {
    var d = document.getElementById('blueprintDetail');
    var html = '<h3>' + escapeHtml(data.name) + '</h3>';
    if (data.source) html += '<div class="bp-source">来源: ' + escapeHtml(data.source.label) + '</div>';

    if (data.component === 'model') {
      var p = state.payload;
      html += '<div class="bp-item"><span class="bp-key">model:</span> <span class="bp-val">' + escapeHtml(p.model || '-') + '</span></div>';
      html += '<div class="bp-item"><span class="bp-key">provider:</span> <span class="bp-val">' + escapeHtml(p.provider || 'pi 默认') + '</span></div>';
      html += '<div class="bp-item"><span class="bp-key">max_tokens:</span> <span class="bp-val">' + escapeHtml(String(p.max_completion_tokens || p.max_tokens || '-')) + '</span></div>';
      html += '<div class="bp-item"><span class="bp-key">temperature:</span> <span class="bp-val">' + escapeHtml(String(p.temperature !== undefined ? p.temperature : '-')) + '</span></div>';
      html += '<div class="bp-item"><span class="bp-key">reasoning:</span> <span class="bp-val">' + escapeHtml(String(p.reasoning_effort || '-')) + '</span></div>';
      html += '<div class="bp-item"><span class="bp-key">来源:</span> <span class="bp-val">settings.json / pi 配置</span></div>';
    } else if (data.component === 'messages') {
      if (data.role) {
        // 该角色下的消息
        var msgs = state.payload.messages || [];
        msgs.forEach(function(m, i) {
          if (m.role !== data.role) return;
          var c = typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
          html += '<div class="bp-item"><span class="bp-item-name">[' + (m.role || '?') + '] #' + (i + 1) + '</span><div class="bp-item-desc">' + escapeHtml(c.substring(0, 150)) + '</div></div>';
        });
      } else {
        var all = state.payload.messages || [];
        all.forEach(function(m, i) {
          var c = typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
          html += '<div class="bp-item"><span class="bp-item-name">[' + (m.role || '?') + '] #' + (i + 1) + '</span><div class="bp-item-desc">' + escapeHtml(c.substring(0, 150)) + '</div></div>';
        });
      }
    } else if (data.component === 'tool') {
      var tool = (state.payload.tools || [])[data.toolIndex];
      if (tool) {
        var name = tool.name || (tool.function && tool.function.name) || 'unknown';
        var desc = tool.description || (tool.function && tool.function.description) || '';
        html += '<div class="bp-item"><span class="bp-key">name:</span> <span class="bp-val">' + escapeHtml(name) + '</span></div>';
        html += '<div class="bp-item"><span class="bp-key">description:</span> <span class="bp-val">' + escapeHtml(desc) + '</span></div>';
        // 参数
        var params = parseToolParams(tool);
        html += '<div class="bp-params"><span class="bp-key">parameters:</span> (' + params.length + ' 个)</div>';
        params.forEach(function(p) {
          var req = p.required ? ' *必填' : '';
          var en = p.enum ? ' enum: ' + p.enum.join('|') : '';
          html += '<div class="bp-param"><span class="bp-param-name">' + escapeHtml(p.name) + '</span><span class="bp-param-type">' + escapeHtml(p.type) + req + '</span>' + (p.description ? '<div class="bp-param-desc">' + escapeHtml(p.description) + '</div>' : '') + (en ? '<div class="bp-param-enum">' + escapeHtml(en) + '</div>' : '') + '</div>';
        });
      }
    } else if (data.component === 'tools') {
      (state.payload.tools || []).forEach(function(t) {
        var name = t.name || (t.function && t.function.name) || 'unknown';
        var desc = t.description || (t.function && t.function.description) || '';
        var src = mapToolSource(name);
        var params = parseToolParams(t);
        html += '<div class="bp-item"><span class="bp-item-name">' + escapeHtml(name) + '</span><span class="bp-source-inline">' + escapeHtml(src.label) + '</span><div class="bp-item-desc">' + escapeHtml(desc) + ' <span class="bp-note">参数 ' + params.length + ' 个</span></div></div>';
      });
    } else if (data.component === 'skill') {
      var sections = parseSections(getDevPrompt());
      var skills = parseSkillsXml(sections.skills || '');
      var s = skills[data.skillIndex];
      if (s) {
        var src = mapSkillSource(s.location);
        html += '<div class="bp-item"><span class="bp-key">name:</span> <span class="bp-val">' + escapeHtml(s.name) + '</span></div>';
        html += '<div class="bp-item"><span class="bp-key">description:</span> <span class="bp-val">' + escapeHtml(s.description) + '</span></div>';
        html += '<div class="bp-item"><span class="bp-key">location:</span> <span class="bp-val bp-loc">' + escapeHtml(s.location) + '</span></div>';
        html += '<div class="bp-item"><span class="bp-key">来源:</span> <span class="bp-val">' + escapeHtml(src.label) + '</span></div>';
      }
    } else if (data.component === 'skills') {
      var sec2 = parseSections(getDevPrompt());
      var skills2 = parseSkillsXml(sec2.skills || '');
      skills2.forEach(function(s, i) {
        var src = mapSkillSource(s.location);
        html += '<div class="bp-item"><span class="bp-item-name">' + escapeHtml(s.name) + '</span><span class="bp-source-inline">' + escapeHtml(src.label) + '</span><div class="bp-item-desc">' + escapeHtml(s.description) + '</div></div>';
      });
    } else if (data.component === 'persona') {
      html += '<div class="editor-container"><textarea class="section-editor" data-section="persona">' + escapeHtml(data.raw || '') + '</textarea></div>';
    } else if (data.component === 'guidelines') {
      var gLines = String(data.raw || '').split('\\n').filter(function(l) { return l.trim().indexOf('-') === 0; });
      html += '<div class="bp-item"><span class="bp-key">共 ' + gLines.length + ' 条准则</span></div>';
      gLines.forEach(function(l) {
        html += '<div class="bp-item bp-guideline">' + escapeHtml(l.trim()) + '</div>';
      });
    } else if (data.component === 'memory') {
      html += '<div class="editor-container"><textarea class="section-editor" data-section="memory">' + escapeHtml(data.raw || '') + '</textarea></div>';
    } else if (data.component === 'other') {
      (data.keys || []).forEach(function(k) {
        var v = state.payload[k];
        html += '<div class="bp-item"><span class="bp-key">' + escapeHtml(k) + ':</span> <span class="bp-val">' + escapeHtml(preview(v)) + '</span></div>';
      });
    } else {
      html += '<div class="editor-container"><textarea class="section-editor" data-section="' + data.component + '">' + escapeHtml(data.raw || '') + '</textarea></div>';
    }
    d.innerHTML = html;
  }

  // ============ 结构树（保留） ============
  function renderNode(key, value, depth, path) {
    var t = getType(value);
    var indent = depth * 18;
    var modifiedClass = state.modified[path] ? ' modified' : '';
    var keyHtml = '<span class="t-key">' + escapeHtml(String(key)) + '</span>';
    if (t === 'object' || t === 'array') {
      var isObj = t === 'object';
      var count = isObj ? Object.keys(value).length : value.length;
      var box = isObj ? '{}' : '[]';
      return '<div class="t-node t-' + t + modifiedClass + '" style="padding-left:' + indent + 'px" data-path="' + path + '">' +
        '<span class="t-toggle" data-path="' + path + '">▸</span>' +
        '<span class="t-icon t-icon-' + t + '">' + (isObj ? '▣' : '▦') + '</span>' + keyHtml +
        '<span class="t-badge">' + box + ' ' + count + '</span>' +
        '</div>' +
        '<div class="t-children" data-parent="' + path + '" style="display:none">' +
        Object.keys(value).map(function(k) { return renderNode(k, value[k], depth + 1, path + '.' + k); }).join('') +
        '</div>';
    } else {
      return '<div class="t-node t-leaf t-' + t + modifiedClass + '" style="padding-left:' + (indent + 24) + 'px" data-path="' + path + '">' +
        '<span class="t-icon t-icon-' + t + '">·</span>' + keyHtml +
        '<span class="t-value t-val-' + t + '" data-path="' + path + '" title="点击编辑">' + escapeHtml(preview(value)) + '</span>' +
        '</div>';
    }
  }

  function renderTree() {
    var html = '<div class="tree-wrap"><div class="tree-root-label">Raw Structure</div><div id="treeRoot">';
    Object.keys(state.payload).forEach(function(k) {
      html += renderNode(k, state.payload[k], 0, k);
    });
    return html + '</div></div>';
  }

  function getByPath(path) {
    return path.split('.').reduce(function(o, k) { return o[k]; }, state.payload);
  }

  function setByPath(path, value) {
    var keys = path.split('.');
    var obj = state.payload;
    for (var i = 0; i < keys.length - 1; i++) obj = obj[keys[i]];
    obj[keys[keys.length - 1]] = value;
    state.modified[path] = true;
  }

  function bindTreeEvents() {
    var treeRoot = document.getElementById('treeRoot');
    if (!treeRoot) return;
    treeRoot.addEventListener('click', function(e) {
      var toggle = e.target.closest('.t-toggle');
      if (toggle) {
        var path = toggle.getAttribute('data-path');
        var children = document.querySelector('.t-children[data-parent="' + path + '"]');
        var isOpen = toggle.textContent === '▾';
        toggle.textContent = isOpen ? '▸' : '▾';
        if (children) children.style.display = isOpen ? 'none' : 'block';
        e.stopPropagation(); return;
      }
      var valEl = e.target.closest('.t-value');
      if (valEl) { startEdit(valEl); e.stopPropagation(); return; }
      var node = e.target.closest('.t-node.t-object, .t-node.t-array');
      if (node) { var tog = node.querySelector('.t-toggle'); if (tog) tog.click(); e.stopPropagation(); }
    });
  }

  function startEdit(el) {
    var path = el.getAttribute('data-path');
    var value = getByPath(path);
    var t = getType(value);
    if (t === 'object' || t === 'array') return;
    var original = t === 'string' ? value : String(value);
    var input = document.createElement('input');
    input.className = 't-edit-input'; input.type = 'text'; input.value = original; input.spellcheck = false;
    el.replaceWith(input); input.focus(); input.select();
    var finish = function(commit) {
      if (!commit) { input.replaceWith(createValueEl(path, value, t)); return; }
      var raw = input.value;
      var newVal;
      if (t === 'string') newVal = raw;
      else if (t === 'number') newVal = raw === '' ? 0 : Number(raw);
      else if (t === 'boolean') newVal = raw === 'true';
      else if (t === 'null') newVal = null;
      else newVal = raw;
      if (newVal !== value) {
        setByPath(path, newVal);
        if (state.jsonEditor) state.jsonEditor.set(JSON.parse(JSON.stringify(state.payload)));
        showMsg('success', '已修改: ' + path);
      }
      input.replaceWith(createValueEl(path, newVal, getType(newVal)));
      renderTreeDOM();
    };
    input.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      if (e.key === 'Escape') { finish(false); }
    });
    input.addEventListener('blur', function() { finish(true); });
  }

  function createValueEl(path, value, t) {
    var el = document.createElement('span');
    el.className = 't-value t-val-' + t;
    el.setAttribute('data-path', path);
    el.textContent = preview(value);
    return el;
  }

  function renderTreeDOM() {
    var root = document.getElementById('treeRoot');
    if (!root) return;
    root.innerHTML = Object.keys(state.payload).map(function(k) { return renderNode(k, state.payload[k], 0, k); }).join('');
    root.querySelectorAll('.t-toggle').forEach(function(t) { t.textContent = '▾'; });
    root.querySelectorAll('.t-children').forEach(function(c) { c.style.display = 'block'; });
  }

  // ============ 其他页面 ============
  function renderOverview() {
    var p = state.payload;
    var msgs = (p.messages || []).length;
    var tools = (p.tools || []).length;
    var devLen = getDevPrompt().length;
    var html = '<div class="page" id="page-overview">';
    html += '<div class="page-header"><div><div class="page-title">Overview</div><div class="page-desc">Context 概览</div></div></div>';
    html += '<div class="params-grid">';
    html += '<div class="param-card"><div class="param-label">Model</div><div class="param-value">' + escapeHtml(p.model || 'N/A') + '</div></div>';
    html += '<div class="param-card"><div class="param-label">Max Tokens</div><div class="param-value">' + (p.max_completion_tokens || 'N/A') + '</div></div>';
    html += '<div class="param-card"><div class="param-label">Messages</div><div class="param-value">' + msgs + '</div></div>';
    html += '<div class="param-card"><div class="param-label">Tools</div><div class="param-value">' + tools + '</div></div>';
    html += '<div class="param-card"><div class="param-label">Developer</div><div class="param-value">' + devLen + ' chars</div></div>';
    html += '</div></div>';
    return html;
  }

  function renderSections() {
    var devText = getDevPrompt();
    var sections = parseSections(devText);
    var names = {
      'available_tools': 'Tools Def', 'guidelines': 'Guidelines', 'skills': 'Skills',
      'memory': 'Memory', 'memory_policy': 'Memory Policy', 'procedural_skills': 'Procedural',
      'search_guidance': 'Search', 'context_mode': 'Context', 'available_memory_tools': 'Memory Tools', 'other': 'Other'
    };
    var html = '<div class="page" id="page-sections">';
    html += '<div class="page-header"><div><div class="page-title">Sections</div><div class="page-desc">System prompt 章节（点击编辑）</div></div></div>';
    html += '<div class="sections-list">';
    Object.keys(sections).forEach(function(k) {
      html += '<div class="section-card"><div class="section-card-head"><span class="section-card-name">' + escapeHtml(names[k] || k) + '</span><span class="section-card-meta">' + sections[k].length + ' chars</span></div>';
      html += '<textarea class="section-editor" data-section="' + k + '">' + escapeHtml(sections[k]) + '</textarea></div>';
    });
    html += '</div></div>';
    return html;
  }

  function renderJsonPage() {
    return '<div class="page" id="page-json"><div class="page-header"><div><div class="page-title">JSON Editor</div><div class="page-desc">编辑原始 JSON</div></div></div><div id="jsonEditorContainer"></div></div>';
  }

  // ============ 主渲染 ============
  function renderNav() {
    var tabs = [
      { id: 'blueprint', name: 'Blueprint' },
      { id: 'tree', name: 'Structure' },
      { id: 'overview', name: 'Overview' },
      { id: 'sections', name: 'Sections' },
      { id: 'json', name: 'JSON' }
    ];
    var html = tabs.map(function(t, i) {
      return '<button class="nav-tab' + (i === 0 ? ' active' : '') + '" data-page="' + t.id + '">' + t.name + '</button>';
    }).join('');
    document.getElementById('navTabs').innerHTML = html;
    document.querySelectorAll('.nav-tab').forEach(function(tab) {
      tab.addEventListener('click', function() { showPage(this.getAttribute('data-page')); });
    });
  }

  function renderAll() {
    renderNav();
    var html = renderBlueprint();
    html += '<div class="page" id="page-tree"><div class="page-header"><div><div class="page-title">Structure</div><div class="page-desc">原始 JSON 结构树 - 点击值可编辑</div></div></div>' + renderTree() + '</div>';
    html += renderOverview();
    html += renderSections();
    html += renderJsonPage();
    document.getElementById('content').innerHTML = html;

    showPage('blueprint');
    initBlueprint();
    bindTreeEvents();
    document.getElementById('btnSave').addEventListener('click', saveAll);
    document.getElementById('btnClose').addEventListener('click', closeServer);

    var container = document.getElementById('jsonEditorContainer');
    if (container) {
      state.jsonEditor = new JSONEditor(container, { modes: ['tree', 'code', 'view', 'form', 'text'], mode: 'tree' });
      state.jsonEditor.set(JSON.parse(JSON.stringify(state.payload)));
    }
  }

  function showPage(id) {
    document.querySelectorAll('.page').forEach(function(p) { p.classList.remove('active'); });
    var page = document.getElementById('page-' + id);
    if (page) page.classList.add('active');
    document.querySelectorAll('.nav-tab').forEach(function(tab) {
      tab.classList.toggle('active', tab.getAttribute('data-page') === id);
    });
    if (id === 'blueprint' && state.blueprintChart) setTimeout(function() { state.blueprintChart.resize(); }, 100);
    if (id === 'json' && state.jsonEditor) setTimeout(function() { state.jsonEditor.resize(); }, 100);
  }

  function saveAll() {
    try {
      var data = state.jsonEditor ? state.jsonEditor.get() : state.payload;
      fetch('/api/save', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
      })
      .then(function(r) { return r.json(); })
      .then(function(r) {
        if (r.success) { state.modified = {}; showMsg('success', '已保存！'); }
        else showMsg('error', '保存失败: ' + r.error);
      })
      .catch(function(e) { showMsg('error', '请求失败: ' + e.message); });
    } catch (e) { showMsg('error', 'JSON 错误: ' + e.message); }
  }

  function closeServer() {
    if (confirm('确定关闭服务器？')) {
      fetch('/api/close').then(function() {
        document.body.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100vh;color:#8b949e;font-family:sans-serif;"><h1>服务器已关闭</h1></div>';
      });
    }
  }

  function showMsg(type, msg) {
    var s = document.getElementById('status');
    s.className = 'status show ' + type;
    s.textContent = msg;
    setTimeout(function() { s.className = 'status'; }, 3000);
  }

  function init() {
    document.getElementById('content').innerHTML = '<div class="loading">加载中...</div>';
    // 并行获取 payload + meta
    var p1 = fetch('/api/payload').then(function(r) { return r.json(); });
    var p2 = fetch('/api/meta').then(function(r) { return r.json(); }).catch(function() { return { packages: [], homeDir: '' }; });
    Promise.all([p1, p2]).then(function(results) {
      var data = results[0];
      state.meta = results[1] || {};
      if (!data || Object.keys(data).length === 0) {
        document.getElementById('content').innerHTML = '<div class="empty"><h2>还没有捕获到 context 数据</h2><p>请先在 pi 中发送消息</p></div>';
        return;
      }
      state.payload = data;
      renderAll();
    }).catch(function(e) {
      document.getElementById('content').innerHTML = '<div class="empty"><h2>加载失败</h2><p>' + escapeHtml(e.message) + '</p></div>';
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
</script>
</body>
</html>`;
  }

  function stopServer(): void {
    if (server) { server.close(); server = null; }
  }

  function startServer(ctx: any): void {
    if (server) stopServer();
    server = createServer((req: IncomingMessage, res: ServerResponse) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      if (req.method === 'OPTIONS') { res.writeHead(200); res.end(); return; }

      if (req.url === '/' || req.url === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(generateHTML());
        return;
      }

      if (req.url === '/api/payload') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(lastPayload || {}));
        return;
      }

      // 返回扩展/包元数据，用于 context 溯源
      if (req.url === '/api/meta') {
        let meta = { packages: [], agentDir: '', homeDir: '' };
        try {
          const settingsPath = join(process.env.PI_CODING_AGENT_DIR || join(require('node:os').homedir(), '.pi', 'agent'), 'settings.json');
          const settings = JSON.parse(readFileSync(settingsPath, 'utf8'));
          meta.packages = settings.packages || [];
        } catch (e) {}
        meta.agentDir = process.env.PI_CODING_AGENT_DIR || '';
        meta.homeDir = require('node:os').homedir();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(meta));
        return;
      }

      if (req.url === '/api/save' && req.method === 'POST') {
        let body = '';
        req.on('data', (c: any) => { body += c; });
        req.on('end', () => {
          try {
            lastPayload = JSON.parse(body);
            const dir = join(process.cwd(), CONFIG_DIR_NAME);
            ensureDir(dir);
            writeFileSync(join(dir, "edited-payload.json"), JSON.stringify(lastPayload, null, 2), "utf8");
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true }));
          } catch (e: any) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, error: e.message }));
          }
        });
        return;
      }

      if (req.url === '/api/close') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
        setTimeout(stopServer, 100);
        return;
      }

      res.writeHead(404); res.end('Not Found');
    });

    server.on('error', (err: any) => {
      if (err.code === 'EADDRINUSE') { serverPort++; server?.listen(serverPort); }
      else { ctx.ui.notify('Server error: ' + err.message, 'error'); }
    });

    server.listen(serverPort, () => {
      const url = 'http://localhost:' + serverPort;
      ctx.ui.notify('Context Manager: ' + url, 'info');
      // 自动打开浏览器
      try {
        const { exec } = require('node:child_process');
        const cmd = process.platform === 'win32'
          ? 'start ' + url
          : process.platform === 'darwin'
            ? 'open ' + url
            : 'xdg-open ' + url;
        exec(cmd);
      } catch (e) {}
    });
  }

  pi.on("before_provider_request", (event, ctx) => {
    lastPayload = event.payload;
    try {
      const dir = join(ctx.cwd, CONFIG_DIR_NAME);
      ensureDir(dir);
      writeFileSync(join(dir, "latest-context.json"), JSON.stringify(lastPayload, null, 2), "utf8");
    } catch (e) {}
  });

  pi.registerCommand("ctx", {
    description: "Context Manager",
    handler: async (args, ctx) => {
      const a = (args || "").toLowerCase().trim();
      if (!a || a === 'help') {
        ctx.ui.notify("/ctx web - Start\n/ctx stop - Stop\n/ctx view - View\n/ctx files - Paths", 'info');
        return;
      }
      if (a === 'web') { startServer(ctx); return; }
      if (a === 'stop') { stopServer(); ctx.ui.notify('Stopped', 'info'); return; }
      if (a === 'view') {
        if (!lastPayload) { ctx.ui.notify('No data', 'warning'); return; }
        ctx.ui.notify(JSON.stringify(lastPayload, null, 2).substring(0, 2000), 'info');
        return;
      }
      if (a === 'files') {
        const dir = join(ctx.cwd, CONFIG_DIR_NAME);
        ctx.ui.notify(dir, 'info');
        return;
      }
      ctx.ui.notify('Unknown: ' + a, 'error');
    }
  });

  pi.on("session_start", async (_, ctx) => {
    if (ctx.hasUI) ctx.ui.notify('Context Manager - /ctx web', 'info');
  });
}
