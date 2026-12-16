"use strict";
/// <reference path="../csgo.d.ts" />
/// <reference path="../inspect.ts" />
/// <reference path="../common/characteranims.ts" />
var PopupPetEvent;
(function (PopupPetEvent) {
    const _m_cp = $.GetContextPanel();
    const _m_elPetFrame = $.GetContextPanel().FindChildInLayoutFile('id-pet-event-frame');
    const _m_elItemModelImagePanel = _m_cp.FindChildInLayoutFile('id-pet-model');
    let _m_elCloseBtn = null;
    let _m_bWaitingOnContinue = false;
    let _m_event;
    let _m_elPreviewPanel;
    const SEQ_FLY_AWAY = 'chick_retirement01';
    const SEQ_GRUMPY_RETIRE = 'chick_retirement02';
    const NEGLECT_FADE_SEC = 5;
    const NEGLECT_LINE_COUNT = 3;
    const NEGLECT_EGG_LINE_COUNT = 3;
    const PLAY_EVENT_DELAY_SEC = .1;
    const DISMISS_DELAY_SEC = 4;
    function _ParsePetEvent() {
        const popupPetParams = _m_cp.GetAttributeString('pet_id', '').split(',');
        const petItemId = popupPetParams.length > 0 ? popupPetParams[0] : '';
        const strSecond = popupPetParams.length > 1 ? popupPetParams[1] : '';
        const bExpired = (strSecond === 'maxage' || strSecond === 'nofood');
        const upgradeLevel = Number(InventoryAPI.GetItemAttributeValue(petItemId, '{uint32}upgrade level'));
        return {
            petItemId: petItemId,
            previousPetItemId: (bExpired || !strSecond) ? petItemId : strSecond,
            upgradeLevel: upgradeLevel,
            expiryReason: bExpired ? strSecond : '',
            bMaxAge: strSecond === 'maxage',
            bEggNoFood: upgradeLevel === 0 && strSecond === 'nofood',
        };
    }
    function Init() {
        _m_event = _ParsePetEvent();
        GameInterfaceAPI.SetChickenAudioExempt('pet_event', true);
        _m_cp.GetParent().GetParent().SetHasClass('pet-event-blur', true);
        _SetupCloseBtn('id-pet-event-close-btn');
        UiToolkitAPI.PlaySoundEvent('Chicken.Popup.Message');
        _m_elPetFrame.AddClass('show');
        _m_elPreviewPanel = _CreatePetPreviewPanel();
        _m_bWaitingOnContinue = true;
        if (_m_event.expiryReason) {
            _SetExpiryText();
        }
        else {
            _SetUpgradeText();
        }
        _SetupBookBtn();
        _SetupContinueBtn();
    }
    PopupPetEvent.Init = Init;
    function _SetExpiryText() {
        const strNeglect = _m_event.bEggNoFood ? 'nofood_egg' : 'nofood';
        const nNeglectLines = _m_event.bEggNoFood ? NEGLECT_EGG_LINE_COUNT : NEGLECT_LINE_COUNT;
        const strTitle = _m_event.bMaxAge ? _m_cp.GetAttributeString('title', '') : '#pet_expired_notification_title_' + strNeglect;
        const strBody = _m_event.bMaxAge ? (_EventPetBookId() !== '' ? '#pet_expired_notification_msg_maxage_book' : '#pet_expired_notification_msg_maxage')
            : '#pet_expired_notification_msg_' + strNeglect + '_' + Math.floor(Math.random() * nNeglectLines);
        _m_cp.SetDialogVariable('title', $.Localize(strTitle, _m_cp));
        _m_cp.SetDialogVariable('body', $.Localize(strBody, _m_cp));
    }
    function _PetBookId(strPetId) {
        if (!strPetId) {
            return '';
        }
        return GameInterfaceAPI.HasPetBook(strPetId) ? strPetId : '';
    }
    function _EventPetBookId() {
        return _PetBookId(_m_cp.GetAttributeString('ack_exp_pet_id', '')) || _PetBookId(InventoryAPI.GetPetItemID());
    }
    function _SetupBookBtn() {
        _m_cp.FindChildInLayoutFile('id-pet-event-book-btn').SetPanelEvent('onactivate', () => {
            UiToolkitAPI.ShowCustomLayoutPopup('', 'file://{resources}/layout/popups/popup_pet_book.xml');
            Close();
        });
    }
    function _SetupContinueBtn() {
        const elContinueBtn = _m_cp.FindChildInLayoutFile('id-pet-event-continue-btn');
        elContinueBtn.SetHasClass('hide-btn', false);
        _m_elCloseBtn.SetHasClass('hide-btn', true);
        _SpawnPetEventItems();
        elContinueBtn.SetPanelEvent('onactivate', () => {
            elContinueBtn.enabled = false;
            elContinueBtn.SetHasClass('hide-btn', true);
            _m_cp.FindChildInLayoutFile('id-pet-event-text').SetHasClass('hide-text', true);
            $.Schedule(PLAY_EVENT_DELAY_SEC, () => { _PlayPetEvent(); });
            _RevealPet();
            $.Schedule(PLAY_EVENT_DELAY_SEC + DISMISS_DELAY_SEC, () => {
                _m_bWaitingOnContinue = false;
                if (_m_event.bMaxAge && _EventPetBookId()) {
                    _m_cp.FindChildInLayoutFile('id-pet-event-book-btn').SetHasClass('hide-btn', false);
                }
                _m_elCloseBtn.SetHasClass('hide-btn', false);
            });
            $.DispatchEvent('CSGOPlaySoundEffect', 'UIPanorama.resetSettings', 'MOUSE');
        });
    }
    function _RevealPet() {
        _m_cp.FindChildInLayoutFile('id-pet-white').AddClass('hide-white');
    }
    function _SetUpgradeText() {
        _m_cp.SetDialogVariable('title', $.Localize(_m_cp.GetAttributeString('title', ''), _m_cp));
        _m_cp.SetDialogVariable('body', $.Localize(_m_cp.GetAttributeString('msg', '') + '_' + _m_event.upgradeLevel, _m_cp));
    }
    function _SetupCloseBtn(btnId) {
        const callbackHandle = _m_cp.GetAttributeInt('callback', -1);
        const closeButton = _m_cp.FindChildTraverse(btnId);
        _m_elCloseBtn = closeButton;
        closeButton.SetPanelEvent('onactivate', () => {
            if (callbackHandle >= 0) {
                UiToolkitAPI.InvokeJSCallback(callbackHandle);
            }
            GameInterfaceAPI.SetChickenAudioExempt('pet_event', false);
            _m_cp.GetParent().GetParent().SetHasClass('pet-event-blur', false);
            _m_elPetFrame.RemoveClass('show');
            _m_cp.FindChildInLayoutFile('id-pet-white').RemoveClass('hide-white');
            $.DispatchEvent('UIPopupButtonClicked', '');
            $.DispatchEvent('CSGOPlaySoundEffect', 'UIPanorama.mainmenu_press_quit', 'MOUSE');
        });
    }
    function Close() {
        if (_m_bWaitingOnContinue) {
            return;
        }
        if (_m_elCloseBtn && _m_elCloseBtn.IsValid()) {
            $.DispatchEvent('Activated', _m_elCloseBtn, 'keyboard');
        }
    }
    PopupPetEvent.Close = Close;
    function _CreatePetPreviewPanel() {
        let mapName = GameInterfaceAPI.GetSettingString('ui_mainmenu_bkgnd_movie') + '_vanity';
        let elItemModelPreviewPanel = $.CreatePanel('MapPreviewPanel', _m_elItemModelImagePanel, 'PetUpgradePanel', {
            'require-composition-layer': 'true',
            'transparent-background': 'false',
            class: 'inspect-model-image-panel',
            camera: 'cam_gloves',
            map: mapName,
            panzoom_enabled: true,
            load_map_char_entities_as_info_targets: 'true',
            load_map_item_entities_as_info_targets: 'true',
        });
        _ResetMapEntities(mapName, elItemModelPreviewPanel);
        return elItemModelPreviewPanel;
    }
    function _SpawnPetEventItems() {
        if (_m_event.expiryReason) {
            if (_m_event.bEggNoFood) {
                _m_elPreviewPanel.SpawnModel('nest', 'models/nest/nest.vmdl', '', 'item11');
                return;
            }
            _m_elPreviewPanel.SpawnItem('adult', _m_event.petItemId, '', 'item13');
            return;
        }
        if (_m_event.upgradeLevel === 1) {
            _m_elPreviewPanel.SpawnModel('nest', 'models/nest/nest.vmdl', '', 'item9');
            _m_elPreviewPanel.SpawnModelWithItemID('egg', 'models/chicken/chicknegg.vmdl', _m_event.previousPetItemId, '', 'item9');
            _m_elPreviewPanel.SpawnItem('chick', _m_event.petItemId, '', 'item9');
        }
        else if (_m_event.upgradeLevel === 2) {
            _m_elPreviewPanel.SpawnItem('chick', _m_event.previousPetItemId, '', 'item11');
            _m_elPreviewPanel.SpawnItem('teen', _m_event.petItemId, '', 'item12');
        }
        else if (_m_event.upgradeLevel === 3) {
            _m_elPreviewPanel.SpawnItem('teen', _m_event.previousPetItemId, '', 'item12');
            _m_elPreviewPanel.SpawnItem('adult', _m_event.petItemId, '', 'item13');
        }
    }
    function _PlayPetEvent() {
        let camera = '';
        if (_m_event.expiryReason) {
            camera = _m_event.bMaxAge ? 'expiration' : _m_event.bEggNoFood ? 'pet_growth_teen' : 'retire';
            _m_elPreviewPanel.TransitionToCamera('cam_' + camera + '_intro', 0);
            _m_elPreviewPanel.FireEntityInput('adult', 'Alpha', '255');
            if (_m_event.bMaxAge) {
                $.Schedule(3, () => {
                    _m_elPreviewPanel.TransitionToCamera('cam_' + camera, 2);
                });
                _m_elPreviewPanel.PlaySequenceOnItem('adult', SEQ_FLY_AWAY);
            }
            else {
                $.Schedule(.25, () => {
                    _m_elPreviewPanel.TransitionToCamera('cam_' + camera, _m_event.bEggNoFood ? 15 : 5);
                });
                $.Schedule(_m_event.bEggNoFood ? 2 : NEGLECT_FADE_SEC, () => { _m_cp.FindChildInLayoutFile('id-pet-model-container').AddClass('fade-black'); });
                if (_m_event.bEggNoFood) {
                    return;
                }
                _m_elPreviewPanel.PlaySequenceOnItem('adult', SEQ_GRUMPY_RETIRE);
            }
            return;
        }
        if (_m_event.upgradeLevel === 1) {
            camera = 'egg_hatch';
            _m_elPreviewPanel.TransitionToCamera('cam_' + camera + '_intro', 0);
            _m_elPreviewPanel.TransitionToCamera('cam_' + camera, 4);
            let hatchNum = 1 + Math.floor(Math.random() * 2);
            _m_elPreviewPanel.PlaySequenceOnItem('egg', 'chicknegg_hatch0' + hatchNum);
            _m_elPreviewPanel.PlaySequenceOnItem('chick', 'chicknegg_hatch0' + hatchNum);
        }
        else if (_m_event.upgradeLevel === 2) {
            camera = 'pet_growth_teen';
            _m_elPreviewPanel.TransitionToCamera('cam_' + camera + '_intro', 0);
            _m_elPreviewPanel.PlaySequenceOnItem('chick', 'chick_chicken_reveal');
            _m_elPreviewPanel.FireEntityInput('teen', 'Alpha', '0');
            _m_elPreviewPanel.PlaySequenceOnItem('teen', 'chick_chicken_reveal');
            $.Schedule(4, () => {
                _m_elPreviewPanel.TransitionToCamera('cam_' + camera, 5);
                _m_elPreviewPanel.FireEntityInput('particle_growth', 'Start');
                _m_elPreviewPanel.FireEntityInput('chick', 'Alpha', '0');
                _m_elPreviewPanel.FireEntityInput('teen', 'Alpha', '255');
            });
        }
        else if (_m_event.upgradeLevel === 3) {
            camera = 'pet_growth_adult';
            _m_elPreviewPanel.TransitionToCamera('cam_' + camera + '_intro', 0);
            _m_elPreviewPanel.TransitionToCamera('cam_' + camera, 3);
            _m_elPreviewPanel.PlaySequenceOnItem('teen', 'chick_chicken_reveal02');
            _m_elPreviewPanel.FireEntityInput('adult', 'Alpha', '0');
            _m_elPreviewPanel.PlaySequenceOnItem('adult', 'chick_chicken_reveal02');
            $.Schedule(3.4, () => {
                _m_elPreviewPanel.FireEntityInput('particle_growth', 'Start');
                _m_elPreviewPanel.FireEntityInput('teen', 'Alpha', '0');
                _m_elPreviewPanel.FireEntityInput('adult', 'Alpha', '255');
            });
        }
    }
    function _ResetMapEntities(mapName, elItemModelPreviewPanel) {
        if (mapName === 'de_nuke_vanity') {
            InspectModelImage.SetSpotlightBrightness(elItemModelPreviewPanel);
        }
        else {
            InspectModelImage.SetSunBrightness(elItemModelPreviewPanel);
        }
        InspectModelImage.DisableItemLighting(elItemModelPreviewPanel);
    }
})(PopupPetEvent || (PopupPetEvent = {}));
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicG9wdXBfcGV0X2V2ZW50LmpzIiwic291cmNlUm9vdCI6IiIsInNvdXJjZXMiOlsiLi4vLi4vLi4vLi4vLi4vY29udGVudC9jc2dvL3Bhbm9yYW1hL3NjcmlwdHMvcG9wdXBzL3BvcHVwX3BldF9ldmVudC50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUEscUNBQXFDO0FBQ3JDLHNDQUFzQztBQUN0QyxvREFBb0Q7QUFFcEQsSUFBVSxhQUFhLENBMld0QjtBQTNXRCxXQUFVLGFBQWE7SUFFdEIsTUFBTSxLQUFLLEdBQUcsQ0FBQyxDQUFDLGVBQWUsRUFBRSxDQUFDO0lBQ2xDLE1BQU0sYUFBYSxHQUFHLENBQUMsQ0FBQyxlQUFlLEVBQUUsQ0FBQyxxQkFBcUIsQ0FBQyxvQkFBb0IsQ0FBQyxDQUFDO0lBQ3RGLE1BQU0sd0JBQXdCLEdBQUcsS0FBSyxDQUFDLHFCQUFxQixDQUFFLGNBQWMsQ0FBRSxDQUFDO0lBQy9FLElBQUksYUFBYSxHQUFtQixJQUFJLENBQUM7SUFDekMsSUFBSSxxQkFBcUIsR0FBRyxLQUFLLENBQUM7SUFFbEMsSUFBSSxRQUFvQixDQUFDO0lBQ3pCLElBQUksaUJBQW9DLENBQUM7SUFFekMsTUFBTSxZQUFZLEdBQUcsb0JBQW9CLENBQUM7SUFDMUMsTUFBTSxpQkFBaUIsR0FBRyxvQkFBb0IsQ0FBQztJQUMvQyxNQUFNLGdCQUFnQixHQUFHLENBQUMsQ0FBQztJQUczQixNQUFNLGtCQUFrQixHQUFHLENBQUMsQ0FBQztJQUM3QixNQUFNLHNCQUFzQixHQUFHLENBQUMsQ0FBQztJQUVqQyxNQUFNLG9CQUFvQixHQUFHLEVBQUUsQ0FBQztJQUNoQyxNQUFNLGlCQUFpQixHQUFHLENBQUMsQ0FBQztJQWM1QixTQUFTLGNBQWM7UUFFdEIsTUFBTSxjQUFjLEdBQUcsS0FBSyxDQUFDLGtCQUFrQixDQUFFLFFBQVEsRUFBRSxFQUFFLENBQUUsQ0FBQyxLQUFLLENBQUUsR0FBRyxDQUFFLENBQUM7UUFDN0UsTUFBTSxTQUFTLEdBQUcsY0FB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