/*:
 * @target MZ
 * @plugindesc 指定スイッチでマウスカーソルの画像を変更します
 * @help 
 * このプラグインは、指定されたスイッチがONのときに、疑似カーソルとして
 * マウスカーソル画像を画面に表示します。さらに、強制デフォルトスイッチが
 * ONのときは、他の変更を無効化しデフォルトカーソルを表示します。
 *
 * @param cursorSwitchId
 * @text カーソル変更スイッチID
 * @type switch
 * @default 1
 * @desc カーソルの画像を変更するためのスイッチIDを指定してください。
 *
 * @param forceDefaultSwitchId
 * @text 強制デフォルトスイッチID
 * @type switch
 * @default 2
 * @desc デフォルトカーソルに戻すためのスイッチID。他の変更を無効化します。
 *
 * @param cursorImage
 * @text カーソル画像
 * @type file
 * @dir img/pictures
 * @desc 使用するマウスカーソルの画像ファイルを指定します。（「img/pictures」フォルダに入れてください）
 *
 * @param cursorOffsetX
 * @text カーソル画像のXオフセット
 * @type number
 * @min -100
 * @max 100
 * @default 0
 * @desc カーソル画像のX方向のオフセットを指定します
 *
 * @param cursorOffsetY
 * @text カーソル画像のYオフセット
 * @type number
 * @min -100
 * @max 100
 * @default 0
 * @desc カーソル画像のY方向のオフセットを指定します
 */
(() => {
    const parameters = PluginManager.parameters('CustomCursor');
    const cursorSwitchId = Number(parameters['cursorSwitchId'] || 1);
    const forceDefaultSwitchId = Number(parameters['forceDefaultSwitchId'] || 2);
    const cursorImage = parameters['cursorImage'] || '';
    const cursorOffsetX = Number(parameters['cursorOffsetX'] || 0);
    const cursorOffsetY = Number(parameters['cursorOffsetY'] || 0);

    console.log("カーソル画像のパラメータ:", cursorImage);
    if (!cursorImage) {
        console.error("エラー: カーソル画像が指定されていません。プラグインのパラメータ設定を確認してください。");
    }

    let customCursorSprite = null;

    const createCursorSprite = () => {
        if (cursorImage && !customCursorSprite) {
            console.log("スプライト生成を開始します");

            customCursorSprite = new Sprite();
            customCursorSprite.bitmap = ImageManager.loadPicture(cursorImage);

            customCursorSprite.bitmap.addLoadListener(() => {
                console.log("カーソル画像が正常にロードされました");
                customCursorSprite.visible = true;
                customCursorSprite.anchor.set(0.5, 0.5);
                SceneManager._scene.addChild(customCursorSprite);
                console.log("スプライトがシーンに追加されました");
            });
        }
    };

    const updateCursorVisibility = () => {
        // 強制デフォルトスイッチがオンの場合、デフォルトカーソルを強制的に表示
        if ($gameSwitches.value(forceDefaultSwitchId)) {
            console.log("強制デフォルトスイッチがオンです。デフォルトのカーソルに戻します");
            if (customCursorSprite) customCursorSprite.visible = false;
            document.body.style.cursor = 'auto';
            return;
        }

        // 通常のカーソル変更処理
        if ($gameSwitches.value(cursorSwitchId)) {
            console.log("スイッチがオンになっています");
            if (!customCursorSprite) createCursorSprite();
            if (customCursorSprite) customCursorSprite.visible = true;
            document.body.style.cursor = 'none';  // カーソルを非表示に
        } else {
            console.log("スイッチがオフになっています");
            if (customCursorSprite) customCursorSprite.visible = false;
            document.body.style.cursor = 'auto';  // デフォルトカーソルを再表示
        }
    };

    const updateCursorPosition = () => {
        if (customCursorSprite && $gameSwitches.value(cursorSwitchId)) {
            customCursorSprite.x = TouchInput.x + cursorOffsetX;
            customCursorSprite.y = TouchInput.y + cursorOffsetY;
            console.log(`カーソル位置: X=${TouchInput.x}, Y=${TouchInput.y}`);
        }
    };

    const _Scene_Map_update = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        _Scene_Map_update.apply(this, arguments);
        updateCursorVisibility();
        updateCursorPosition();
    };

    const _Scene_Map_terminate = Scene_Map.prototype.terminate;
    Scene_Map.prototype.terminate = function() {
        _Scene_Map_terminate.apply(this, arguments);
        if (customCursorSprite) {
            this.removeChild(customCursorSprite);
            customCursorSprite = null;
        }
        document.body.style.cursor = 'auto';
        console.log("シーン終了: カーソルをリセットしました");
    };
})();
