const HOST_URL = 'http://127.0.0.1:4180/v1/embed.html';
const iframe = document.createElement('iframe');
iframe.src = HOST_URL;
iframe.hidden = true;
iframe.width = '0';
iframe.height = '0';
document.body.append(iframe);
setTimeout(() => {
  (window as unknown as { __FRAME_BLOCKED__: boolean }).__FRAME_BLOCKED__ = true;
}, 500);
