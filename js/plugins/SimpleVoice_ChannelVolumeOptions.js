//=============================================================================
// SimpleVoice_ChannelVolumeOptions.js
// ----------------------------------------------------------------------------
// Add-on plugin for SimpleVoice.js (RPG Maker MZ)
// Provides per-channel voice volume settings in the Options menu.
// ----------------------------------------------------------------------------
// (C)2026
// This software is released under the MIT License.
// http://opensource.org/licenses/mit-license.php
//=============================================================================

/*:
 * @target MZ
 * @plugindesc [Add-on] SimpleVoiceのチャンネル別ボイス音量をオプションに追加します。
 * @author Patch by mokyu
 *
 * @help
 * このプラグインは「SimpleVoice.js」の追加パッチです。
 * SimpleVoice.js 本体は改造せず、別プラグインとして差し込むだけで
 * チャンネルごとのボイス音量調整を可能にします。
 *
 * ■導入順
 * PluginCommonBase.js
 * SimpleVoice.js
 * （任意）SimpleVoice_WaitFix.js 等
 * SimpleVoice_ChannelVolumeOptions.js  ←これ
 *
 * ■仕様
 * - Options に「チャンネル0〜(Count-1)」の音量項目を追加します。
 * - 再生時に、指定チャンネルの倍率を voice.volume に掛けてから SimpleVoice に渡します。
 * - すでに再生中のボイスも、オプション変更時に音量だけ即時反映します。
 *
 * ■注意
 * - SimpleVoice.js が先に読み込まれていないと動きません。
 * - チャンネル番号が範囲外の場合は 100% 扱いになります。
 *
 * 利用規約：
 *  改変、再配布、商用利用可。
 */

/*~struct~Dummy:
 */

/*:
 * @param enable
 * @text 有効化
 * @type boolean
 * @default true
 *
 * @param channelCount
 * @text チャンネル数
 * @type number
 * @min 1
 * @max 100
 * @default 8
 * @desc チャンネル0〜(数-1)までの項目を作ります。

 * @param channelNames
 * @text チャンネル表示名
 * @type string[]
 * @default []
 * @desc 例: ["会話","喘ぎ","システム"] のように指定します。未指定のchはプレフィックス+番号で表示されます。
 *
 * @param namePrefix
 * @text 表示名プレフィックス
 * @type string
 * @default ボイス ch
 * @desc 例: 「ボイス ch0」「ボイス ch1」…のように表示されます。

 * @param volumeStep
 * @text 音量変更ステップ
 * @type number
 * @min 1
 * @max 100
 * @default 5
 * @desc オプションで左右したときに増減する量です。1にすると0〜100を1刻みで調整できます。
 *
 * @param defaultValue
 * @text 初期値
 * @type number
 * @min 0
 * @max 100
 * @default 100

 * @note
 * 旧版では volumeStep が二重定義でした。
 * MZのプラグイン管理画面や保存値の読み出しで、
 * どちらの定義が採用されるかが環境依存になる可能性があるため、
 * 本版では重複定義を削除しています。
 *
 * @param showOnlyUsedChannels
 * @text 使用チャンネルだけ表示
 * @type boolean
 * @default false
 * @desc trueにすると「実際に再生されたことのあるch」だけ表示します。
 */

(() => {
    'use strict';

    const script = document.currentScript;

    // PluginManagerEx があれば使う。
    const param = (window.PluginManagerEx && PluginManagerEx.createParameter)
        ? PluginManagerEx.createParameter(script)
        : (() => {
            const raw = PluginManager.parameters(script.src.split('/').pop());
            const toBool = v => String(v) === 'true';
            const toNum  = v => Number(v || 0);
            return {
                enable: toBool(raw.enable ?? true),
                channelCount: toNum(raw.channelCount ?? 8),
                channelNames: (() => {
                    // MZのstring[]は JSON 文字列かカンマ区切りで来ることがある。
                    const v = raw.channelNames;
                    if (v == null) return [];
                    if (Array.isArray(v)) return v.map(String);
                    const s = String(v).trim();
                    if (!s) return [];
                    try {
                        const parsed = JSON.parse(s);
                        return Array.isArray(parsed) ? parsed.map(String) : [];
                    } catch (_) {
                        return s.split(',').map(x => x.trim()).filter(Boolean);
                    }
                })(),
                namePrefix: String(raw.namePrefix ?? 'ボイス ch'),
                defaultValue: toNum(raw.defaultValue ?? 100),
                volumeStep: Math.max(1, Math.min(100, toNum(raw.volumeStep ?? 5) || 5)),
                showOnlyUsedChannels: toBool(raw.showOnlyUsedChannels ?? false),
            };
        })();

    if (!param.enable) return;

    // 本体が無いなら諦める。
    if (!window.AudioManager || typeof AudioManager.playVoice !== 'function') {
        console.warn('[SimpleVoice_ChannelVolumeOptions] SimpleVoice.js が先に読み込まれていません。');
        return;
    }

    const clamp100 = n => Math.max(0, Math.min(100, Number(n) || 0));
    const count = Math.max(1, Math.min(100, Number(param.channelCount) || 1));
    // Window_Options の音量項目の増減幅(%)
    // ※ 以前の版で未定義変数 step を参照していたため、ここで明示的に定義する。
    const step = Math.max(1, Math.min(100, Number(param.volumeStep) || 5));
    const displayNameForChannel = (ch) => {
        const list = Array.isArray(param.channelNames) ? param.channelNames : [];
        const name = list[ch];
        if (name != null && String(name).trim()) return String(name).trim();
        return `${param.namePrefix}${ch}`;
    };


    // 「一度でも使われたch」だけ表示したい場合の記録。
    // Config に保存しない。表示の都合だけ。
    const usedChannels = new Set();

    // ------------------------------------------------------------
    // ConfigManager: チャンネル別音量の保存
    // ------------------------------------------------------------
    const makeSymbol = (ch) => `voiceChVol${ch}`;

    for (let ch = 0; ch < count; ch++) {
        const symbol = makeSymbol(ch);
        if (ConfigManager[symbol] == null) {
            ConfigManager[symbol] = clamp100(param.defaultValue);
        }
    }

    const _ConfigManager_makeData = ConfigManager.makeData;
    ConfigManager.makeData = function() {
        const config = _ConfigManager_makeData.apply(this, arguments);
        for (let ch = 0; ch < count; ch++) {
            const symbol = makeSymbol(ch);
            config[symbol] = clamp100(this[symbol]);
        }
        return config;
    };

    const _ConfigManager_applyData = ConfigManager.applyData;
    ConfigManager.applyData = function(config) {
        _ConfigManager_applyData.apply(this, arguments);
        for (let ch = 0; ch < count; ch++) {
            const symbol = makeSymbol(ch);
            if (Object.prototype.hasOwnProperty.call(config, symbol)) {
                this[symbol] = this.readVolume(config, symbol);
            } else {
                this[symbol] = clamp100(param.defaultValue);
            }
        }
    };

    // ------------------------------------------------------------
    // Window_Options: チャンネル別項目を追加
    // ------------------------------------------------------------
    const _Window_Options_addVolumeOptions = Window_Options.prototype.addVolumeOptions;
    Window_Options.prototype.addVolumeOptions = function() {
        _Window_Options_addVolumeOptions.apply(this, arguments);

        // ここで並ぶ順は「BGM/SE/ME...」の後ろ。
        for (let ch = 0; ch < count; ch++) {
            if (param.showOnlyUsedChannels && !usedChannels.has(ch)) continue;
            this.addCommand(displayNameForChannel(ch), makeSymbol(ch));
        }
    };

    // ON/OFFではなく「%」表記の数値として扱う。
    const _Window_Options_isVolumeSymbol = Window_Options.prototype.isVolumeSymbol;
    Window_Options.prototype.isVolumeSymbol = function(symbol) {
        if (symbol && symbol.startsWith('voiceChVol')) return true;
        return _Window_Options_isVolumeSymbol.apply(this, arguments);
    };

    const _Window_Options_volumeOffset = Window_Options.prototype.volumeOffset;
    Window_Options.prototype.volumeOffset = function() {
        const symbol = this.commandSymbol(this.index());
        if (symbol && symbol.startsWith('voiceChVol')) return step;
        return _Window_Options_volumeOffset.apply(this, arguments);
    };

    // オプション変更時、再生中のボイス音量へ即反映。
    const _Window_Options_setConfigValue = Window_Options.prototype.setConfigValue;
    Window_Options.prototype.setConfigValue = function(symbol, value) {
        _Window_Options_setConfigValue.apply(this, arguments);
        if (symbol && symbol.startsWith('voiceChVol')) {
            if (AudioManager.refreshVoiceChannelVolumes) {
                AudioManager.refreshVoiceChannelVolumes();
            }
        }
    };

    // ------------------------------------------------------------
    // AudioManager: playVoice をラップしてチャンネル倍率を掛ける
    // ------------------------------------------------------------
    const _AudioManager_playVoice = AudioManager.playVoice;

    AudioManager.getVoiceChannelRate = function(channel) {
        const ch = Number(channel) || 0;
        const symbol = makeSymbol(ch);
        if (ch >= 0 && ch < count && ConfigManager[symbol] != null) {
            return clamp100(ConfigManager[symbol]);
        }
        return 100;
    };

    // 再生中のバッファ音量だけ更新。
    // pitch/pan には触れない。
    AudioManager.refreshVoiceChannelVolumes = function() {
        if (!this._voiceBuffers) return;
        const master = Number(this._voiceVolume ?? 100);
        this._voiceBuffers.forEach(buf => {
            if (!buf || !buf.isPlaying || !buf.isPlaying()) return;
            if (buf._svBaseVolume == null) return;
            const rate = this.getVoiceChannelRate(buf.channel);
            const base = Number(buf._svBaseVolume);
            const v = (master * (base * rate / 100)) / 10000;
            buf.volume = Math.max(0, Math.min(1, v));
        });
    };

    AudioManager.playVoice = function(voice, loop, channel) {
        const ch = Number(channel ?? voice?.channel ?? 0);
        usedChannels.add(ch);

        const baseVol = clamp100(voice?.volume ?? 90);
        const rate = this.getVoiceChannelRate(ch);
        const modVoice = Object.assign({}, voice, { volume: Math.round(baseVol * rate / 100) });

        const beforeLen = Array.isArray(this._voiceBuffers) ? this._voiceBuffers.length : 0;
        _AudioManager_playVoice.call(this, modVoice, loop, ch);

        // SimpleVoice が push した「直近のバッファ」にメタ情報を付与する。
        // スキップされた場合(同一ch同一ボイス再生中)は push されないので何もしない。
        if (Array.isArray(this._voiceBuffers) && this._voiceBuffers.length > beforeLen) {
            const buf = this._voiceBuffers[this._voiceBuffers.length - 1];
            if (buf) buf._svBaseVolume = baseVol;
        }
    };

})();
