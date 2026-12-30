function rewriteBlockMsg() {
  const locationUrl = new URL(window.location);
  const targetString = locationUrl.searchParams.get('target');

  const theme = locationUrl.searchParams.get('theme') || 'light';
  document.body.classList.add(theme);

  if (typeof browser !== 'undefined' && browser.storage && browser.storage.local) {
    browser.storage.local.get('extensionSettings').then((storage) => {
      const settings = Array.isArray(storage.extensionSettings) ? storage.extensionSettings : [];
      const darkModeSetting = settings.find((item) => item.key === 'darkMode');
      if (!darkModeSetting || darkModeSetting.value === 'auto') {
        return;
      }
      document.body.classList.remove('light', 'dark');
      document.body.classList.add(darkModeSetting.value === 'on' ? 'dark' : 'light');
    }).catch(() => {});
  }

  const target = new URL(targetString);
  const blockMessage = document.createElement('h2');
  const blockPre = document.createTextNode('Your impulse to visit ');
  const targetLink = document.createElement('a');
  targetLink.setAttribute('href', target);
  targetLink.textContent = target.hostname;

  const blockPost = document.createTextNode(' is successfully blocked!');
  blockMessage.appendChild(blockPre);
  blockMessage.appendChild(targetLink);
  blockMessage.appendChild(blockPost);

  const impulseMsg = document.getElementById('impulse-msg');
  while (impulseMsg.firstChild) {
    impulseMsg.removeChild(impulseMsg.firstChild);
  }
  impulseMsg.appendChild(blockMessage);
}

rewriteBlockMsg();
