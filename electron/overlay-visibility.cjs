class OverlayVisibility {
  constructor(window, { beforeShow = () => {}, afterHide = () => {}, updateShape = () => {},
    ignoreAtCursor = () => false, duration = 200, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
    Object.assign(this, { window, beforeShow, afterHide, updateShape, ignoreAtCursor, duration, setTimer, clearTimer });
    this.visible = null;
    this.suspended = 0;
    this.generation = 0;
  }

  dispose() {
    this.generation++;
    this.clearTimer(this.hideTimer);
    this.clearTimer(this.repairTimer);
  }

  inputReady(epoch) {
    if (epoch === this.generation) this.clearTimer(this.repairTimer);
  }

  send(type, value) {
    if (!this.window.isDestroyed()) this.window.webContents.send('state', { type, value });
  }

  setIgnored(ignored, force = false) {
    if (force || this.ignored !== ignored) this.window.setIgnoreMouseEvents(ignored);
    this.ignored = ignored;
  }

  repairInput() {
    // Cycling click-through refreshes the Windows input surface without enabling mouse forwarding.
    this.window.setFocusable(false);
    this.setIgnored(true, true);
    this.updateShape();
    this.setIgnored(this.ignoreAtCursor(), true);
    this.send('input-reset', this.generation);
  }

  scheduleRepair(delay) {
    const epoch = this.generation;
    this.repairTimer = this.setTimer(() => {
      if (epoch === this.generation && this.visible && !this.suspended && !this.window.isDestroyed()) this.repairInput();
    }, delay);
    this.repairTimer.unref?.();
  }

  recover() {
    const w = this.window;
    if (this.visible !== true || this.suspended || w.isDestroyed()) return false;
    if (!w.isVisible()) {
      this.applyVisibility(false);
      return true;
    }
    this.dispose();
    w.setOpacity(1);
    this.repairInput();
    this.scheduleRepair(700);
    return true;
  }

  suspend() {
    this.suspended++;
    if (this.suspended === 1 && !this.window.isDestroyed()) {
      this.dispose();
      this.window.setFocusable(false);
      this.setIgnored(true);
      this.window.setOpacity(0);
      this.send('input-reset', this.generation);
      this.send('view-visible', false);
      this.afterHide();
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.suspended--;
      if (!this.suspended && this.visible !== null && !this.window.isDestroyed()) this.applyVisibility(false);
    };
  }

  set(visible, reduced = false) {
    if (this.visible === visible || this.window.isDestroyed()) return;
    this.visible = visible;
    if (!this.suspended) this.applyVisibility(!reduced);
  }

  applyVisibility(animate) {
    this.dispose();
    const epoch = this.generation;
    const w = this.window;
    if (this.visible) {
      w.setOpacity(1);
      this.setIgnored(true);
      if (!w.isVisible()) w.showInactive();
      this.repairInput();
      this.beforeShow();
      this.send('overlay-visibility', { visible: true, animate });
      this.scheduleRepair(animate ? this.duration + 40 : 700);
      return;
    }
    w.setFocusable(false);
    this.setIgnored(true);
    this.send('input-reset', epoch);
    this.send('overlay-visibility', { visible: false, animate });
    this.afterHide();
    const finish = () => {
      if (epoch === this.generation && !this.visible && !w.isDestroyed()) w.setOpacity(0);
    };
    if (animate && w.isVisible()) {
      this.hideTimer = this.setTimer(finish, this.duration);
      this.hideTimer.unref?.();
    } else finish();
  }
}
module.exports = { OverlayVisibility };
