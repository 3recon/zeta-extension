// 바깥 페이지 MAIN 월드: 콘솔이나 자동화 도구에서 부르는 진입점.
//   await m0probe('inspect')                       iframe 쪽 명령
//   await m0probe('status', {}, { target: 'ext' })  확장 상태
//   await m0probe('reload', {}, { target: 'ext' })  확장을 디스크에서 다시 읽기(이후 페이지 새로고침)
window.m0probe = (cmd, args = {}, { target = 'frame', timeoutMs = 60000 } = {}) =>
  new Promise((resolve) => {
    const id = Math.random().toString(36).slice(2);
    const done = (r) => { clearTimeout(timer); window.removeEventListener('message', onMsg); resolve(r); };
    const onMsg = (e) => {
      if (e.source === window && e.data && e.data.__m0probe === 'result' && e.data.id === id) done(e.data.result);
    };
    const timer = setTimeout(() => done({ error: 'timeout' }), timeoutMs);
    window.addEventListener('message', onMsg);
    window.postMessage({ __m0probe: 'cmd', id, cmd, args, target }, '*');
  });
