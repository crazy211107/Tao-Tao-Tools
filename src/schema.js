import Ajv from 'ajv'
import Ajv2019 from 'ajv/dist/2019.js'
import Ajv2020 from 'ajv/dist/2020.js'
import formats from 'ajv-formats'
import { parseTree, findNodeAtLocation } from 'jsonc-parser'

const messages = {
  required: '缺少必填字段',
  additionalProperties: '不允许额外字段',
  type: '字段类型不符',
  format: '格式不符合要求',
  enum: '不在允许的枚举中',
  minimum: '低于最小值',
  maximum: '超过最大值',
  pattern: '与正则规则不匹配',
  minLength: '长度不足',
  minItems: '数组元素不足',
}
// 在独立 Worker 内同步编译，只解析当前文档和 Ajv 内置定义。
export function validateSchema(s, raw) {
  if (!raw?.trim()) throw Error('请填写 JSON Schema 规则或载入示例')
  if (raw.length > 512000) throw Error('Schema 超过 512,000 字符')
  let schema, doc
  try {
    schema = JSON.parse(raw)
  } catch (e) {
    throw Error('Schema 语法错误 · ' + e.message)
  }
  try {
    doc = JSON.parse(s)
  } catch (e) {
    throw Error('数据语法错误 · ' + e.message)
  }
  const uri = schema?.$schema || 'http://json-schema.org/draft-07/schema#'
  const version = uri.includes('2020-12') ? '2020-12' : uri.includes('2019-09') ? '2019-09' : 'draft-07'
  const Engine = version === '2020-12' ? Ajv2020 : version === '2019-09' ? Ajv2019 : Ajv
  let validate
  try {
    const ajv = new Engine({
      allErrors: true,
      strictSchema: true,
      strictTypes: false,
      strictTuples: false,
      ownProperties: true,
      logger: false,
    })
    formats(ajv)
    validate = ajv.compile(schema)
    if (validate.$async) throw Error('不支持异步规则')
  } catch (e) {
    throw Error('Schema 规则错误 · ' + e.message)
  }
  const valid = validate(doc)
  const errors = validate.errors || [],
    tree = valid ? null : parseTree(s)
  const issues = errors.slice(0, 100).map(({ instancePath, keyword, message, params, schemaPath }) => {
    const parts = instancePath
      .split('/')
      .slice(1)
      .map((x) => x.replaceAll('~1', '/').replaceAll('~0', '~'))
    if (keyword === 'additionalProperties') parts.push(params.additionalProperty)
    let node = tree
    for (const k of parts) node = findNodeAtLocation(node, [node.type === 'array' ? Number(k) : k]) || node
    return {
      path: instancePath || '/',
      message: (messages[keyword] || keyword) + ' · ' + message,
      rule: schemaPath,
      offset: node.offset,
      length: Math.min(node.length, 120),
      params,
    }
  })
  const report = { version, valid, total: errors.length, issues }
  return {
    text: JSON.stringify(report, null, 2),
    issues,
    invalid: !valid,
    note:
      'JSON Schema ' +
      version +
      ' · ' +
      (valid ? '校验通过' : errors.length + ' 处不符合规则' + (errors.length > 100 ? '，显示前 100 处' : '')),
  }
}
