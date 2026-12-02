/*:
 * @target MZ
 * @plugindesc SimpleVoice チャンネル選択式ボイス待機（並列コモン停止を防ぐ） v5.0
 * @author patch by DBT
 *
 * @help
 * SimpleVoice の PLAY_VOICE 実行後に「指定チャンネルの音声が再生終了するまで」
 * 実行元のイベント（その interpreter）だけを待機させます。
 *
 * ■v5.0 目的
 * - 「台詞ログ(ch3)を待機させたいが、並列コモンのSE(ch2)まで止まる」を防止。
 * - 待機対象チャンネルを明示指定し、対象外チャンネルでは絶対に待機しません。
 * - 既存バッファへの再ラベリング（ch上書き）を行いません。
 *
 * ■導入順（重要）
 * SimpleVoice（本体）より下に配置してください。
 *
 * @param EnableWait
 * @text 待機機能を有効
 * @type boolean
 * @default true
 *
 * @param WaitChannels
 * @text 待機対象チャンネル
 * @type string
 * @default 3
 * @desc 例: 3  または 0,3 のようにカンマ区切り。ここに入れたchだけ待機します。
 *
 * @param WaitMode
 * @text 待機判定の単位
 * @type select
 * @option チャンネル番号
 * @value channel
 * @option ファイル名（name）
 * @value name
 * @default channel
 *
 * @param MatchName
 * @text name一致を厳密化
 * @type boolean
 * @default false
 * @desc WaitMode=name の時。trueで完全一致、falseで「含む」一致。
 */

(() => {
    'use strict';

    const pluginName = document.currentScript.src.match(/([^/]+)\.js$/)[1];
    const p = PluginManager.parameters(pluginName);

    const enableWait = p.EnableWait === 'true';
    const waitChannels = String(p.WaitChannels || '3')
        .split(',')
        .map(s => Number(s.trim()))
        .filter(n => Number.isFinite(n));
    const waitMode = p.WaitMode || 'channel';
    const matchNameStrict = p.MatchName === 'true';

    if (!enableWait) return;

    const toNum = (v) => {
        if (v === undefined || v === null || v === '') return null;
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
    };
    const toStr = (v) => (v ?? '').toString();

    const isPlaying = (buf) => !!(buf && buf.isPlaying && buf.isPlaying());

    const getBufChannel = (buf) => {
        const raw = (buf.channel !== undefined && buf.channel !== null) ? buf.channel : buf._sv_channel;
        const n = Number(raw);
        return Number.isFinite(n) ? n : null;
    };

    const getBufName = (buf) => {
        const raw = (buf.path !== undefined && buf.path !== null) ? buf.path : buf._sv_name;
        return (raw ?? '').toString();
    };

    const nameMatches = (bufName, targetName) => {
        if (matchNameStrict) return bufName === targetName;
        return bufName.includes(targetName);
    };

    // ---- 再生直後の「新規バッファだけ」を記録（既存バッファは絶対に触らない）
    const _AudioManager_playVoice = AudioManager.playVoice;
    if (typeof _AudioManager_playVoice !== 'function') return;

    AudioManager.playVoice = function(voice, loop, channel) {
        const beforeLen = Array.isArray(this._voiceBuffers) ? this._voiceBuffers.length : 0;
        _AudioManager_playVoice.apply(this, arguments);

        const after = Array.isArray(this._voiceBuffers) ? this._voiceBuffers : [];
        if (after.length <= beforeLen) return;

        // 追加された範囲から「再生中のもの」を1つだけ採用
        for (let i = after.length - 1; i >= beforeLen; i--) {
            const buf = after[i];
            if (!isPlaying(buf)) continue;

            // SimpleVoiceがchannel/pathを持たないケース向けに、最低限だけ補助情報を付ける
            const ch = toNum(channel);
            if (ch !== null && buf.channel === undefined) buf._sv_channel = ch;

            const vname = (voice && typeof voice === 'object') ? toStr(voice.name) : toStr(voice);
            if (vname && buf.path === undefined) buf._sv_name = vname;

            break;
        }
    };

    AudioManager.isVoiceStillPlaying = function(target) {
        if (this.filterPlayingVoice) this.filterPlayingVoice();
        const buffers = Array.isArray(this._voiceBuffers) ? this._voiceBuffers : [];
        if (!target) return false;

        const tCh = toNum(target.channel);
        const tName = toStr(target.name);

        return buffers.some(buf => {
            if (!isPlaying(buf)) return false;

            if (waitMode === 'channel') {
                const bch = getBufChannel(buf);
                return (bch !== null && tCh !== null) ? (bch === tCh) : false;
            } else {
                const bn = getBufName(buf);
                if (!tName) return false;
                return nameMatches(bn, tName);
            }
        });
    };

    const _PluginManager_callCommand = PluginManager.callCommand;
    PluginManager.callCommand = function(thisObj, pluginNameArg, commandName, args) {
        _PluginManager_callCommand.apply(this, arguments);

        if (commandName !== 'PLAY_VOICE') return;
        if (!pluginNameArg || typeof pluginNameArg !== 'string') return;

        // SimpleVoice系のみ対象（形だけ一致で巻き込まない）
        if (!pluginNameArg.toLowerCase().includes('simplevoice')) return;

        // 実行元 interpreter を最優先（並列コモンを別 interpreter のままにする）
        const interpreter = (thisObj instanceof Game_Interpreter) ? thisObj : null;
        if (!interpreter) return;

        const ch = toNum(args && args.channel);
        if (ch === null) return;

        // 待機対象チャンネル以外は絶対に待機しない
        if (!waitChannels.includes(ch)) return;

        const name = toStr(args && args.name);
        interpreter._sv_waitTarget = { channel: ch, name };
        interpreter.setWaitMode('voice');
    };

    const _Game_Interpreter_updateWaitMode = Game_Interpreter.prototype.updateWaitMode;
    Game_Interpreter.prototype.updateWaitMode = function() {
        if (this._waitMode === 'voice' && this._sv_waitTarget) {
            if (!AudioManager.isVoiceStillPlaying(this._sv_waitTarget)) {
                this._waitMode = '';
                this._sv_waitTarget = null;
                return false;
            }
            return true;
        }
        return _Game_Interpreter_updateWaitMode.apply(this, arguments);
    };
})();
