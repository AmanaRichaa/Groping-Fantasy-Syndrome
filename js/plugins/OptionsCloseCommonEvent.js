/*:
 * @target MZ
 * @plugindesc オプション画面を閉じたときにコモンイベントを起動する v1.0
 * @author mokyu
 *
 * @help
 * ■概要
 * オプション画面（Scene_Options）を閉じて前の画面に戻ったタイミングで、
 * 指定したコモンイベントを自動的に予約します。
 *
 * ■注意
 * - 予約は $gameTemp.reserveCommonEvent() を使用します。
 * - OnlyOnMap=true の場合、マップに戻ったときのみ実行されます。
 *
 * @param CommonEventId
 * @text 起動するコモンイベントID
 * @type common_event
 * @default 1
 *
 * @param OnlyOnMap
 * @text マップに戻ったときのみ起動
 * @type boolean
 * @default true
 *
 * @param EnableSwitchId
 * @text 有効化スイッチID（0で常に有効）
 * @type switch
 * @default 0
 */

(() => {
  "use strict";

  const pluginName = document.currentScript.src.match(/([^/]+)\.js$/)[1];
  const p = PluginManager.parameters(pluginName);

  const commonEventId = Math.max(0, Number(p.CommonEventId || 0));
  const onlyOnMap = p.OnlyOnMap === "true";
  const enableSwitchId = Math.max(0, Number(p.EnableSwitchId || 0));

  const FLAG_KEY = "_optCloseCommonEventPending";

  const isEnabled = () => {
    if (commonEventId <= 0) return false;
    if (enableSwitchId <= 0) return true;
    return !!($gameSwitches && $gameSwitches.value(enableSwitchId));
  };

  const _Scene_Options_terminate = Scene_Options.prototype.terminate;
  Scene_Options.prototype.terminate = function() {
    _Scene_Options_terminate.call(this);
    if (!isEnabled()) return;
    SceneManager[FLAG_KEY] = true;
  };

  const _SceneManager_onSceneStart = SceneManager.onSceneStart;
  SceneManager.onSceneStart = function() {
    _SceneManager_onSceneStart.call(this);

    if (!SceneManager[FLAG_KEY]) return;
    SceneManager[FLAG_KEY] = false;

    if (!isEnabled()) return;

    const scene = this._scene;
    if (onlyOnMap && !(scene instanceof Scene_Map)) return;

    if ($gameTemp && $gameTemp.reserveCommonEvent) {
      $gameTemp.reserveCommonEvent(commonEventId);
    }
  };
})();
