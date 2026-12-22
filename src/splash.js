// Logo của màn hình tải: nạp trước app.js, là file riêng vì CSP của daemon không cho script viết thẳng trong trang.
fetch('assets/icon.svg').then(r => r.text()).then(t => { document.querySelector('#splash .mark').innerHTML = t; }).catch(() => {});
