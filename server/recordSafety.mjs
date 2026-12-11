export function assertTrustedRequest(request) {
  const host = request.headers.host
  const origin = request.headers.origin
  const method = request.method || 'GET'
  const writing = !['GET', 'HEAD', 'OPTIONS'].includes(method)
  if (!['127.0.0.1:5183', '127.0.0.1:5184'].includes(host)) {
    const error = new Error('请求 Host 不受信任。')
    error.statusCode = 403
    throw error
  }
  if (origin && origin !== 'http://127.0.0.1:5183') {
    const error = new Error('请求来源不受信任。')
    error.statusCode = 403
    throw error
  }
  if (writing && (request.headers['x-showcase-client'] !== '1' || !String(request.headers['content-type'] || '').toLowerCase().startsWith('application/json'))) {
    const error = new Error('写入请求缺少展示版专用请求头或 JSON 内容类型。')
    error.statusCode = 403
    throw error
  }
}

export function assertSafeRecordWrite(current, input) {
  if (!current) return
  if (current.entityType !== input.entityType) {
    const error = new Error('保存已被阻止：临时草稿不能覆盖正式草稿，正式草稿也不能写入临时记录。')
    error.statusCode = 409
    error.code = 'RECORD_TYPE_CONFLICT'
    throw error
  }
  if (input.entityType === 'draft' && input.baseVersion !== current.version) {
    const error = new Error('这篇草稿已在另一个页面更新。当前页面的内容没有被写入，请先保留当前文字并重新载入最新版本。')
    error.statusCode = 409
    error.code = 'STALE_DRAFT_VERSION'
    throw error
  }
}


export function assertSafeDraftDelete(current, baseVersion) {
  if (current?.entityType !== 'draft') return
  if (Number(baseVersion) !== current.version) {
    const error = new Error('删除已被阻止：这篇草稿已在另一个页面更新，请刷新后再决定是否删除。')
    error.statusCode = 409
    error.code = 'STALE_DRAFT_VERSION'
    throw error
  }
}
