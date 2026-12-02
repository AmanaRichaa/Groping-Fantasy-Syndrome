/*:
 * @target MZ
 * @plugindesc LogMessage オプション画面で消えない＆復帰後も流れる修正パッチ v1.0
 * @author patch by mokyu
 *
 * @help
 * LogMessage.js（kido0617 DB改変）用の互換パッチです。
 *
 * ■解決する問題
 * - オプション画面を開くとログが全部消える
 * - オプション画面を開いた後、以後ログが一切追加されない
 *
 * ■仕組み
 * - LogMessageContainer を「グローバルに保持」し、Scene切替後に再アタッチします。
 * - オプション中は表示を外し、戻ったら Scene_Map.start 後に安全に付け直します。
 *
 * ■導入順
 * LogMessage.js より下に配置してください。
 *
 * ※このパッチ単体ではログ表示機能はありません（元の LogMessage.js が必要）。
 */

(() => {
  'use strict';

  const GLOBAL_KEY = '_logMessageGlobalContainer';

  const isLogContainer = (obj) => {
    // LogMessage.js 内の function LogMessageContainer のインスタンスを想定
    return !!(obj && obj.constructor && obj.constructor.name === 'LogMessageContainer');
  };

  const findLogContainerInScene = (scene) => {
    if (!scene || !scene.children) return null;
    // Sceneの直下だけで見つからない場合があるので深く探索
    const stack = [...scene.children];
    while (stack.length) {
      const node = stack.pop();
      if (isLogContainer(node)) return node;
      if (node && node.children && node.children.length) {
        for (const c of node.children) stack.push(c);
      }
    }
    return null;
  };

  const findSpritesetMap = (scene) => {
    if (!scene || !scene.children) return null;
    for (const c of scene.children) {
      if (c && c.constructor && c.constructor.name === 'Spriteset_Map') return c;
    }
    return null;
  };

  const detach = (container) => {
    if (container && container.parent) {
      container.parent.removeChild(container);
    }
  };

  const attachToMapScene = (scene, container) => {
    if (!scene || !container) return;
    // 既にどこかに付いてるなら一旦外す（親の寿命切れを避ける）
    detach(container);

    const ss = findSpritesetMap(scene);
    if (ss) {
      // 元プラグインの意図：タイマーの下（ピクチャの上）に入れる
      let inserted = false;
      for (let i = 0; i < ss.children.length; i++) {
        const ch = ss.children[i];
        if (ch && ch.constructor && ch.constructor.name === 'Sprite_Timer') {
          ss.addChildAt(container, i);
          inserted = true;
          break;
        }
      }
      if (!inserted) ss.addChild(container);
    } else {
      // 念のため
      scene.addChild(container);
    }
    scene._logMessageWindow = container;
  };

  const syncScenePointer = (scene) => {
    const g = SceneManager[GLOBAL_KEY];
    if (g && scene) scene._logMessageWindow = g;
  };

  // --- Scene_Options: 表示だけ外す（ログ本体は保持）
  const _Scene_Options_start = Scene_Options.prototype.start;
  Scene_Options.prototype.start = function() {
    _Scene_Options_start.call(this);

    // もしグローバル未保持なら、遷移直前のSceneから拾える場合があるので拾う
    if (!SceneManager[GLOBAL_KEY]) {
      const prev = findLogContainerInScene(SceneManager._previousScene);
      if (prev) SceneManager[GLOBAL_KEY] = prev;
    }

    const g = SceneManager[GLOBAL_KEY] || findLogContainerInScene(this);
    if (g) {
      SceneManager[GLOBAL_KEY] = g;
      detach(g); // オプション中は非表示
    }
    syncScenePointer(this);
  };

  // --- Scene_Map: start後なら_windowLayerやspritesetが揃ってるので安全に再接続
  const _Scene_Map_start = Scene_Map.prototype.start;
  Scene_Map.prototype.start = function() {
    _Scene_Map_start.call(this);

    let g = SceneManager[GLOBAL_KEY];
    if (!g) {
      g = findLogContainerInScene(this);
      if (g) SceneManager[GLOBAL_KEY] = g;
    }
    if (g) attachToMapScene(this, g);
  };

  // --- SceneManager: シーン開始時にポインタを同期（ログ追加がScene依存で途切れないように）
  const _SceneManager_onSceneStart = SceneManager.onSceneStart;
  SceneManager.onSceneStart = function() {
    _SceneManager_onSceneStart.call(this);

    // どこかのシーンにLogMessageContainerが存在していたらグローバル保持
    if (!this[GLOBAL_KEY]) {
      const found = findLogContainerInScene(this._scene);
      if (found) this[GLOBAL_KEY] = found;
    }
    syncScenePointer(this._scene);
  };

})();
