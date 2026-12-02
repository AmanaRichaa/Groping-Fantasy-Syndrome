/*:
 * @target MZ
 * @plugindesc マウスカーソルが指定ピクチャの上にあるときにスイッチをONにする
 * @help
 * このプラグインは、マウスカーソルが指定したピクチャの上にある場合にスイッチをONにします。
 * ピクチャの透明な部分は判定から除外されます。
 *
 * @param pictureIds
 * @text ピクチャIDリスト
 * @desc 判定対象のピクチャIDのリスト（カンマ区切りで複数指定）
 * @type string
 * @default 1,2,3
 *
 * @param switchId
 * @text スイッチID
 * @desc マウスカーソルがピクチャの上にあるときにONにするスイッチID
 * @type switch
 * @default 1
 *
 * @param globalSwitchId
 * @text 全体判定スイッチID
 * @desc このスイッチがONのとき、すべてのピクチャでマウスオーバー判定を行う
 * @type switch
 * @default 2
 */

(() => {
    const parameters = PluginManager.parameters('MouseOverPictureSwitch');
    const pictureIds = parameters['pictureIds'].split(',').map(id => Number(id.trim()));
    const switchId = Number(parameters['switchId'] || 1);
    const globalSwitchId = Number(parameters['globalSwitchId'] || 2);

    // 透明判定専用のキャンバスを用意する
    const offscreenCanvas = document.createElement('canvas');
    const offscreenContext = offscreenCanvas.getContext('2d');

    // Bitmapのプロトタイプを拡張して透明度を取得
    Bitmap.prototype.getAlphaPixel = function(x, y) {
        // 透明判定のために画像データをオフスクリーンキャンバスに描画
        offscreenCanvas.width = this.width;
        offscreenCanvas.height = this.height;
        offscreenContext.clearRect(0, 0, this.width, this.height);
        offscreenContext.drawImage(this._image, 0, 0);

        const imageData = offscreenContext.getImageData(x, y, 1, 1);
        const data = imageData.data;
        return { alpha: data[3] };
    };

    // 指定したピクセルが透明かどうかを判定する関数
    function isTransparentPixel(bitmap, x, y) {
        if (!bitmap.isReady()) {
            return true; // ビットマップのロードが完了していない場合は透明とみなす
        }

        if (x < 0 || y < 0 || x >= bitmap.width || y >= bitmap.height) {
            return true;
        }
        
        // ピクセルのRGBAデータを取得
        const pixel = bitmap.getAlphaPixel(x, y);
        return pixel.alpha === 0; // Alpha値が0の場合は透明とみなす
    }

    // マウスカーソルが指定のピクチャの上にあるかどうかを判定し、スイッチを切り替える
    const _Scene_Map_update = Scene_Map.prototype.update;
    Scene_Map.prototype.update = function() {
        _Scene_Map_update.apply(this, arguments);

        const mouseX = TouchInput.x;
        const mouseY = TouchInput.y;

        // 全体判定スイッチがONの場合はすべてのピクチャを判定
        const targetPictureIds = $gameSwitches.value(globalSwitchId)
            ? Array.from({ length: 100 }).map((_, i) => i + 1)
            : pictureIds;

        let isCursorOnPicture = false;

        for (const pictureId of targetPictureIds) {
            const picture = $gameScreen.picture(pictureId);
            if (!picture) continue;

            const bitmap = ImageManager.loadPicture(picture.name());
            if (!bitmap || !bitmap.isReady()) {
                continue;
            }

            const pictureX = picture.x();
            const pictureY = picture.y();
            const scaleX = picture.scaleX() / 100;
            const scaleY = picture.scaleY() / 100;
            const adjustedX = Math.floor((mouseX - pictureX) / scaleX);
            const adjustedY = Math.floor((mouseY - pictureY) / scaleY);

            if (adjustedX >= 0 && adjustedY >= 0 && adjustedX < bitmap.width && adjustedY < bitmap.height) {
                if (!isTransparentPixel(bitmap, adjustedX, adjustedY)) {
                    isCursorOnPicture = true;
                    break;
                }
            }
        }

        $gameSwitches.setValue(switchId, isCursorOnPicture);
    };
})();
