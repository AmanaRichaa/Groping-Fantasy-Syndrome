//=============================================================================
// FixImageLoading_MZ.js
// ----------------------------------------------------------------------------
// Original (MV): FixImageLoading.js
// Copyright (c) 2015-2017 Triacontane
// This software is released under the MIT License.
// http://opensource.org/licenses/mit-license.php
// ----------------------------------------------------------------------------
// MZ Port: (c) 2026
//  - Does NOT hook renderer internals.
//  - Delays bitmap swap (and optional frame changes) until the new bitmap is ready.
//=============================================================================

/*:
 * @target MZ
 * @plugindesc Prevents flicker while images are loading by keeping the previous image until load completes.
 * @author Triacontane (original) / MZ port
 *
 * @help
 * When you show an uncached image, RPG Maker may briefly display a blank texture,
 * which looks like flicker.
 * This plugin prevents it by delaying the bitmap swap until the new bitmap is ready.
 *
 * If you want to clear the image, explicitly erase the picture or set the bitmap to null.
 *
 * This plugin has no plugin commands.
 *
 * Terms:
 *  - You may modify and redistribute without permission.
 *  - No restrictions on commercial or adult content usage.
 */

(function() {
    'use strict';

    // In MZ, some sprites can receive setFrame calls very early during initialization.
    // If internal frame rectangles are missing, the engine's setFrame will crash.
    function ensureSpriteFrames(sprite) {
        const Rect = (typeof Rectangle !== 'undefined')
            ? Rectangle
            : (typeof PIXI !== 'undefined' && PIXI.Rectangle ? PIXI.Rectangle : null);
        if (!Rect) return;
        if (!sprite._frame) sprite._frame = new Rect(0, 0, 0, 0);
        if (!sprite._realFrame) sprite._realFrame = new Rect(0, 0, 0, 0);
        if (!sprite._spriteFrame) sprite._spriteFrame = new Rect(0, 0, 0, 0);
    }

    // Guard: if Sprite.prototype.bitmap is not a defined accessor, do nothing.
    const desc = Object.getOwnPropertyDescriptor(Sprite.prototype, 'bitmap');
    if (!desc || typeof desc.set !== 'function' || typeof desc.get !== 'function') {
        console.warn('FixImageLoading_MZ: Sprite.prototype.bitmap accessor not found. Plugin disabled.');
        return;
    }

    const _getBitmap = desc.get;
    const _setBitmap = desc.set;

    // Patch bitmap setter.
    Object.defineProperty(Sprite.prototype, 'bitmap', {
        configurable: true,
        enumerable: true,
        get: function() {
            return _getBitmap.call(this);
        },
        set: function(value) {
            ensureSpriteFrames(this);

            // Clear case: allow immediate.
            if (!value) {
                this._pendingFixImageLoadingBitmap = null;
                this._pendingFixImageLoadingFrame = null;
                _setBitmap.call(this, value);
                return;
            }

            // Ready: allow immediate.
            if (value.isReady && value.isReady()) {
                this._pendingFixImageLoadingBitmap = null;
                _setBitmap.call(this, value);

                // Apply any delayed frame after the swap.
                if (this._pendingFixImageLoadingFrame) {
                    const f = this._pendingFixImageLoadingFrame;
                    this._pendingFixImageLoadingFrame = null;
                    if (this.setFrame) this.setFrame(f.x, f.y, f.width, f.height);
                }
                return;
            }

            // Not ready.
            // If there's no current bitmap yet (startup / first assignment), we MUST set immediately.
            // Otherwise, some engine sprites (notably Sprite_Character) will crash when they try to read
            // bitmap.width while we are "keeping" an undefined bitmap.
            const currentBitmap = _getBitmap.call(this);
            if (!currentBitmap) {
                this._pendingFixImageLoadingBitmap = null;
                this._pendingFixImageLoadingFrame = null;
                _setBitmap.call(this, value);
                return;
            }

            // Keep current bitmap, remember pending.
            this._pendingFixImageLoadingBitmap = value;

            // Attach a one-shot listener.
            if (value.addLoadListener) {
                value.addLoadListener(() => {
                    // Only apply if still pending this bitmap.
                    if (this._pendingFixImageLoadingBitmap === value) {
                        this._pendingFixImageLoadingBitmap = null;
                        _setBitmap.call(this, value);

                        // Apply delayed frame updates.
                        if (this._pendingFixImageLoadingFrame) {
                            const f = this._pendingFixImageLoadingFrame;
                            this._pendingFixImageLoadingFrame = null;
                            if (this.setFrame) this.setFrame(f.x, f.y, f.width, f.height);
                        }
                    }
                });
            } else {
                // Fallback: no listener available, just set it (best effort).
                _setBitmap.call(this, value);
            }
        }
    });

    // Patch setFrame to delay frame changes while a bitmap swap is pending.
    if (Sprite.prototype.setFrame) {
        const _Sprite_setFrame = Sprite.prototype.setFrame;
        Sprite.prototype.setFrame = function(x, y, width, height) {
            ensureSpriteFrames(this);
            if (this._pendingFixImageLoadingBitmap) {
                this._pendingFixImageLoadingFrame = { x, y, width, height };
                return;
            }
            _Sprite_setFrame.call(this, x, y, width, height);
        };
    }

})();
