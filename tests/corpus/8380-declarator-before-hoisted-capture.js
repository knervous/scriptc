// A function declaration a later declarator of the same statement needs, capturing what an earlier one declares.
let made = 0
function timer(fn, ms) { return { fire() { fn(ms) } } }
function open(limit) {
  const sent = []
      , id = ++made
      , backend = { pid: null }
      , idle = timer(end, limit)
      , late = timer(end, limit + 1)
  let count = 0
  function end(ms) {
    count += ms
    sent.push(`${id}:${ms}:${count}`)
    backend.pid = sent.length
  }
  idle.fire()
  late.fire()
  return `${sent.join()} ${backend.pid}`
}
console.log(open(5), open(7))
