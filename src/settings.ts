// Minimal settings page: click-through, autostart, scale.
interface TauriGlobal {
  core: { invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> };
}
const tauri = (window as unknown as { __TAURI__?: TauriGlobal }).__TAURI__;
const clickThrough = document.querySelector<HTMLInputElement>('#click-through')!;
const autostart = document.querySelector<HTMLInputElement>('#autostart')!;
const scale = document.querySelector<HTMLInputElement>('#scale')!;
const statusEl = document.querySelector<HTMLParagraphElement>('#status')!;

interface PetSettings { scale: number; clickThrough: boolean; autostart: boolean }

async function load(): Promise<void> {
  if (!tauri) { statusEl.textContent = '浏览器预览模式，设置不可用'; return; }
  try {
    const s = await tauri.core.invoke<PetSettings>('get_settings');
    clickThrough.checked = s.clickThrough;
    autostart.checked = s.autostart;
    scale.value = String(s.scale || 1);
  } catch (e) {
    statusEl.textContent = `读取设置失败：${String(e)}`;
  }
}

clickThrough.addEventListener('change', () => {
  void tauri?.core.invoke('set_click_through', { enabled: clickThrough.checked })
    .then(() => { statusEl.textContent = clickThrough.checked ? '鼠标穿透已开，托盘菜单可关回' : '鼠标穿透已关'; })
    .catch((e) => { statusEl.textContent = `设置失败：${String(e)}`; });
});
autostart.addEventListener('change', () => {
  void tauri?.core.invoke('set_autostart', { enabled: autostart.checked })
    .then(() => { statusEl.textContent = autostart.checked ? '开机自启已开' : '开机自启已关'; })
    .catch((e) => { statusEl.textContent = `设置失败：${String(e)}`; });
});
scale.addEventListener('input', () => {
  void tauri?.core.invoke('set_scale', { scale: Number(scale.value) }).catch(() => undefined);
});

void load();
