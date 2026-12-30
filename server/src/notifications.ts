// File role: Defines reusable in-app notification markup, styling and browser behavior.

/** Host element shared by all transient notices and action prompts. */
export const notification_markup = '<div id="app_notifications" class="app_notifications" aria-live="polite" aria-relevant="additions"></div>';

/** Visual system for reusable success, information, warning, error and confirmation cards. */
export const notification_styles = String.raw`
.app_notifications{position:fixed;top:92px;right:24px;z-index:1200;display:flex;flex-direction:column;align-items:flex-end;gap:12px;width:min(420px,calc(100vw - 32px));pointer-events:none}
.app_notification{--notification-bg:#20bd64;--notification-fg:#fff;--notification-accent:#087c3b;position:relative;display:grid;grid-template-columns:42px minmax(0,1fr) 30px;gap:12px;width:100%;padding:18px 16px 16px;border:1px solid color-mix(in srgb,var(--notification-bg),#fff 20%);border-radius:14px;background:var(--notification-bg);color:var(--notification-fg);box-shadow:0 14px 38px #14284630;pointer-events:auto;animation:notification_in .18s ease-out}
.app_notification[data-type=info]{--notification-bg:#2878d0;--notification-accent:#15569b}.app_notification[data-type=warning]{--notification-bg:#e8a522;--notification-fg:#25344b;--notification-accent:#a56b00}.app_notification[data-type=error]{--notification-bg:#c8463c;--notification-accent:#913029}.app_notification[data-type=confirmation]{--notification-bg:#22b963;--notification-accent:#087c3b}
.app_notification_icon{width:40px;height:40px;display:grid;place-items:center;border-radius:12px;background:#ffffff26;font-size:22px;font-weight:700;line-height:1}
.app_notification_copy{min-width:0;align-self:center}.app_notification_title{margin:0 0 5px;color:inherit;font-size:16px;font-weight:700;line-height:1.25}.app_notification_message{margin:0;color:inherit;font-size:13px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere;opacity:.96}
.app_notification_close{align-self:start;width:30px;min-width:30px;height:30px;min-height:30px;padding:0;border:0;border-radius:7px;background:#ffffff1c;color:inherit;font-size:21px;line-height:1}.app_notification_close:hover{background:#ffffff35}
.app_notification_actions{grid-column:2/4;display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;margin-top:2px}.app_notification_action{min-height:34px;padding:7px 14px;border:1px solid #ffffff75;border-radius:999px;background:var(--notification-accent);color:#fff;font-size:12px;font-weight:700;line-height:1.2;white-space:nowrap}.app_notification_action[data-variant=quiet]{background:#ffffff24;color:var(--notification-fg)}.app_notification_action:hover,.app_notification_action:focus-visible{background:color-mix(in srgb,var(--notification-accent),#000 12%);color:#fff;filter:none}.app_notification_action[data-variant=quiet]:hover,.app_notification_action[data-variant=quiet]:focus-visible{background:#ffffff38;color:var(--notification-fg)}.app_notification_action:focus-visible{outline:3px solid #fff;outline-offset:2px}.app_notification_close:hover,.app_notification_close:focus-visible{background:#ffffff35;color:var(--notification-fg)}
@keyframes notification_in{from{opacity:0;transform:translateY(-7px)}to{opacity:1;transform:translateY(0)}}
@media(max-width:650px){.app_notifications{top:14px;right:12px;width:calc(100vw - 24px)}.app_notification{grid-template-columns:34px minmax(0,1fr) 28px;gap:9px;padding:13px}.app_notification_icon{width:34px;height:34px;font-size:19px}.app_notification_title{font-size:14px}}
`;

/** Install the notification API used for all transient messages and in-app confirmations. */
export const notification_runtime = String.raw`
class InAppNotifications {
  constructor(host) { this.host = host; this.sequence = 0; }
  show(options = {}) {
    const type = ['success','info','warning','error','confirmation'].includes(options.type) ? options.type : 'success';
    const card = document.createElement('section');
    card.className = 'app_notification'; card.dataset.type = type;
    card.setAttribute('role', type === 'error' ? 'alert' : 'status');
    card.setAttribute('aria-label', options.title || (type === 'error' ? 'Error notification' : 'Notification'));
    if (options.colors) {
      if (options.colors.background) card.style.setProperty('--notification-bg', options.colors.background);
      if (options.colors.foreground) card.style.setProperty('--notification-fg', options.colors.foreground);
      if (options.colors.accent) card.style.setProperty('--notification-accent', options.colors.accent);
    }
    const id = 'notification_' + (++this.sequence);
    card.dataset.notificationId = id;
    const icon = document.createElement('span'); icon.className = 'app_notification_icon'; icon.setAttribute('aria-hidden','true');
    icon.textContent = options.icon || ({success:'✓',info:'i',warning:'!',error:'×',confirmation:'?'})[type];
    const copy = document.createElement('div'); copy.className = 'app_notification_copy';
    if (options.title) { const title = document.createElement('h2'); title.className = 'app_notification_title'; title.textContent = options.title; copy.append(title); }
    const message = document.createElement('p'); message.className = 'app_notification_message'; message.textContent = String(options.message || ''); copy.append(message);
    const close = document.createElement('button'); close.type = 'button'; close.className = 'app_notification_close'; close.textContent = '×'; close.setAttribute('aria-label','Dismiss notification');
    close.addEventListener('click', () => { this.dismiss(id); options.on_dismiss?.(); });
    card.append(icon, copy, close);
    const buttons = Array.isArray(options.buttons) ? options.buttons : [];
    if (buttons.length) {
      const actions = document.createElement('div'); actions.className = 'app_notification_actions';
      for (const item of buttons) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'app_notification_action';
        button.textContent = item.label || 'Continue'; button.dataset.variant = item.variant || 'primary';
        if (item.color) button.style.setProperty('--notification-accent', item.color);
        button.addEventListener('click', async () => {
          button.disabled = true;
          try {
            const keep_open = item.action ? await item.action() === false : false;
            if (!keep_open && options.dismiss_on_action !== false) this.dismiss(id);
          } catch (error) {
            this.dismiss(id);
            this.show({type:'error',title:'Action could not be completed',message:error instanceof Error ? error.message : String(error)});
          } finally { button.disabled = false; }
        });
        actions.append(button);
      }
      card.append(actions);
    }
    this.host.append(card);
    while (this.host.children.length > 4) this.host.firstElementChild.remove();
    const duration = Number.isFinite(options.duration) ? options.duration : (buttons.length ? 0 : 6500);
    if (duration > 0) window.setTimeout(() => this.dismiss(id), duration);
    if (options.focus_action && buttons.length) card.querySelector('.app_notification_action')?.focus();
    return { id, dismiss: () => this.dismiss(id) };
  }
  dismiss(id) { this.host.querySelector('[data-notification-id="' + id + '"]')?.remove(); }
  confirm(options = {}) {
    return new Promise(resolve => {
      this.show({
        type:'confirmation', icon:options.icon || '?', title:options.title || 'Please confirm', message:options.message || '', duration:0,focus_action:true,
        buttons:[
          {label:options.cancel_label || 'Cancel',variant:'quiet',action:() => resolve(false)},
          {label:options.confirm_label || 'Continue',variant:'primary',action:() => resolve(true)},
        ],
        on_dismiss:() => resolve(false),
      });
    });
  }
}
const notifications = new InAppNotifications(document.getElementById('app_notifications'));
window.otc_notifications = notifications;
`;
