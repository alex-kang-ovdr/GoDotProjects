// These servers can start processes. Only accept direct local clients.
export function allowLocalRequest(req, port) {
  const { host, origin, forwarded } = req.headers;
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
    && ['127.0.0.1', 'localhost', '[::1]'].some(name => host === name + ':' + port)
    && !forwarded && !req.headers['x-forwarded-for'] && !req.headers['cf-ray']
    && (!origin || origin === 'http://' + host);
}
