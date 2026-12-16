"use strict";
/// <reference path="../csgo.d.ts" />
/// <reference path="popup_capability_header.ts" />
/// <reference path="popup_inspect_action-bar.ts" />
/// <reference path="popup_inspect_shared.ts" />
/// <reference path="../common/iteminfo.ts" />
/// <reference path="../inspect.ts" />
var SelectItemForCapability;
(function (SelectItemForCapability) {
    let _m_cp = $.GetContextPanel();
    let _m_elItemList = _m_cp.FindChildInLayoutFile('id-popup-select-item-list');
    SelectItemForCapability.oCapabilityInfo = {
        capability: '',
        initialItemId: '',
        popupVisible: false,
        bWorkshopItemPreview: false,
        bIsMultiSelect: false
    };
    function Init() {
        SelectItemForCapability.oCapabilityInfo.initialItemId = _m_cp.GetAttributeString('itemid', '');
        SelectItemForCapability.oCapabilityInfo.secondaryItemId = _m_cp.GetAttributeString('secondaryItemid', '');
        SelectItemForCapability.oCapabilityInfo.bWorkshopItemPreview = _m_cp.GetAttributeString("bWorkshopItemPreview", 'false') === 'true' ? true : false;
        SelectItemForCapability.oCapabilityInfo.capability = _m_cp.GetAttributeString("capability", '');
        SelectItemForCapability.oCapabilityInfo.bIsMultiSelect = (SelectItemForCapability.oCapabilityInfo.capability === "casketstore" || SelectItemForCapability.oCapabilityInfo.capability === "casketretrieve");
        SelectItemForCapability.oCapabilityInfo.popupVisible = true;
        $.DispatchEvent('CapabilityPopupIsOpen', true);
        _m_cp.FindChildInLayoutFile('id-initial-item-image').itemid = SelectItemForCapability.oCapabilityInfo.initialItemId;
        _m_elItemList.SetHasClass('inv-multi-select-allow', SelectItemForCapability.oCapabilityInfo.bIsMultiSelect);
        _m_cp.SetDialogVariable('item-name', InventoryAPI.GetItemNameUncustomized(SelectItemForCapability.oCapabilityInfo.initialItemId));
        _SetTitle();
        let elDropDownParent = _m_cp.FindChildInLayoutFile('id-dropdown-container');
        _AddSortDropdownToNavBar(elDropDownParent);
        _UpdateMultiSelectDisplay();
    }
    SelectItemForCapability.Init = Init;
    function _SetTitle() {
        let szPrefixString = '#inv_select_item_use_capability';
        if (SelectItemForCapability.oCapabilityInfo.capability === 'can_stattrack_swap') {
            szPrefixString = InventoryAPI.IsTool(SelectItemForCapability.oCapabilityInfo.initialItemId) ?
                '#inv_select_item_use_capability' :
                '#inv_select_item_stattrack_swap_capability';
        }
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'can_collect') {
            let defName = InventoryAPI.GetItemDefinitionName(SelectItemForCapability.oCapabilityInfo.initialItemId);
            szPrefixString = (defName === 'casket') ?
                '#inv_select_item_tostoreincasket' :
                '#inv_select_casketitem_tostorethis';
        }
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'casketcontents') {
            szPrefixString = '#inv_select_casketcontents';
        }
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'casketretrieve') {
            szPrefixString = '#inv_select_casketretrieve';
        }
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'casketstore') {
            szPrefixString = '#inv_select_casketstore';
        }
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'craft_souvenir') {
            szPrefixString = '#inv_select_item_craft_souvenir';
        }
        _m_cp.AddClass('PopupSelectItemForCapability_' + SelectItemForCapability.oCapabilityInfo.capability);
        _m_cp.SetDialogVariable('title', $.Localize(szPrefixString, _m_cp));
    }
    function _AddSortDropdownToNavBar(elDropDownParent) {
        let elDropdown = elDropDownParent.FindChildInLayoutFile('InvSortDropdown');
        let count = InventoryAPI.GetSortMethodsCount();
        for (let i = 0; i < count; i++) {
            let sort = InventoryAPI.GetSortMethodByIndex(i);
            let newEntry = $.CreatePanel('Label', elDropdown, sort, {
                class: 'DropDownMenu'
            });
            newEntry.text = $.Localize('#' + sort);
            elDropdown.AddOption(newEntry);
        }
        elDropdown.SetPanelEvent('oninputsubmit', () => UpdateSort());
        elDropdown.SetSelected(GameInterfaceAPI.GetSettingString("newest"));
    }
    function UpdateSort() {
        let elDropdown = _m_cp.FindChildInLayoutFile('InvSortDropdown');
        const sortString = (!elDropdown || !elDropdown.GetSelected()) ? 'newest' : elDropdown.GetSelected().id;
        let filterApplicationToPhantomItems = ItemInfo.IsFauxOrRentalOrPreviewTool(SelectItemForCapability.oCapabilityInfo.initialItemId) ? '' : ',is_rental:false,is_sealed:false';
        let capabilityFilter = SelectItemForCapability.oCapabilityInfo.capability + ':' + SelectItemForCapability.oCapabilityInfo.initialItemId + filterApplicationToPhantomItems;
        $.DispatchEvent('SetInventoryFilter', _m_elItemList, 'any', 'any', 'any', sortString, capabilityFilter, '');
        _ShowHideNoItemsMessage();
    }
    SelectItemForCapability.UpdateSort = UpdateSort;
    function _ShowHideNoItemsMessage() {
        let count = _m_elItemList.count;
        let elParent = _m_elItemList.GetParent();
        let elEmpty = elParent.FindChildInLayoutFile('id-select-item-empty-lister');
        if (count > 0) {
            elEmpty.visible = false;
            return;
        }
        let emptyText = '';
        elEmpty.SetDialogVariable('type', InventoryAPI.GetItemName(SelectItemForCapability.oCapabilityInfo.initialItemId));
        if ((SelectItemForCapability.oCapabilityInfo.capability === 'can_stattrack_swap') && !InventoryAPI.IsTool(SelectItemForCapability.oCapabilityInfo.initialItemId))
            emptyText = $.Localize('#inv_empty_lister_for_stattrackswap', elEmpty);
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'can_collect')
            emptyText = $.Localize('#inv_empty_lister_nocaskets', elEmpty);
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'craft_souvenir')
            emptyText = $.Localize('#inv_empty_lister_for_craft_souvenir', elEmpty);
        else
            emptyText = $.Localize('#inv_empty_lister_for_use', elEmpty);
        elEmpty.SetDialogVariable('empty-text', emptyText);
        elEmpty.visible = true;
    }
    function _UpdateMultiSelectDisplay() {
        const elMultiSelectDisplay = _m_cp.FindChildInLayoutFile('id-popup-select-multi-item-display');
        if (!SelectItemForCapability.oCapabilityInfo.bIsMultiSelect) {
            elMultiSelectDisplay.visible = false;
            return;
        }
        let count = _m_elItemList.selectedItemCount;
        elMultiSelectDisplay.SetDialogVariableInt('count', count);
        _m_cp.FindChildInLayoutFile('id-popup-select-multi-item-btn').enabled = (count > 0);
        elMultiSelectDisplay.visible = true;
    }
    function ClosePopUp() {
        if (_m_cp.IsValid()) {
            const callbackFunc = _m_cp.GetAttributeInt('callback', -1);
            if (callbackFunc != -1) {
                UiToolkitAPI.InvokeJSCallback(callbackFunc);
            }
        }
        SelectItemForCapability.oCapabilityInfo.popupVisible = false;
        $.DispatchEvent('CSGOPlaySoundEffect', 'inventory_inspect_close', 'MOUSE');
        $.DispatchEvent('CapabilityPopupIsOpen', false);
        $.DispatchEvent('BlurPopupPanel', 'popup-lootlist-item-inspect-' + SelectItemForCapability.oCapabilityInfo.initialItemId, false);
        $.DispatchEvent('UIPopupButtonClicked', '');
    }
    SelectItemForCapability.ClosePopUp = ClosePopUp;
    function _OnItemTileActivated(itemTile, itemid) {
        $.DispatchEvent('CSGOPlaySoundEffect', 'inventory_item_select', 'MOUSE');
        if (SelectItemForCapability.oCapabilityInfo.capability === 'can_sticker') {
            _CapabilityCanStickerAction(SortIdsIntoToolAndItemID(itemid, SelectItemForCapability.oCapabilityInfo.initialItemId), SelectItemForCapability.oCapabilityInfo.bWorkshopItemPreview);
        }
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'can_wrap_sticker') {
            _CapabilityWrapStickerAsKeychainAction(SortIdsIntoToolAndItemID(itemid, SelectItemForCapability.oCapabilityInfo.initialItemId, ItemInfo.IsSticker));
        }
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'nameable') {
            _CapabilityNameableAction(SortIdsIntoToolAndItemID(itemid, SelectItemForCapability.oCapabilityInfo.initialItemId));
        }
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'can_keychain') {
            _CapabilityCanKeychainAction(SortIdsIntoToolAndItemID(itemid, SelectItemForCapability.oCapabilityInfo.initialItemId), SelectItemForCapability.oCapabilityInfo.bWorkshopItemPreview);
        }
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'remove_keychain') {
            _CapabilityRemoveKeychainAction(SortIdsIntoToolAndItemID(itemid, SelectItemForCapability.oCapabilityInfo.initialItemId));
        }
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'can_patch') {
            _CapabilityCanPatchAction(SortIdsIntoToolAndItemID(itemid, SelectItemForCapability.oCapabilityInfo.initialItemId));
        }
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'decodable') {
            _CapabilityDecodableAction(SortIdsIntoToolAndItemID(itemid, SelectItemForCapability.oCapabilityInfo.initialItemId));
        }
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'can_stattrack_swap') {
            _CapabilityStatTrakSwapAction(SelectItemForCapability.oCapabilityInfo, itemid);
        }
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'can_collect') {
            _CapabilityPutIntoCasketAction(itemid, SelectItemForCapability.oCapabilityInfo.initialItemId);
        }
        if (SelectItemForCapability.oCapabilityInfo.capability === 'casketretrieve') {
            let listPanel = itemTile.FindAncestor("id-popup-select-item-list");
            listPanel.OnItemActivated(itemid);
            _UpdateMultiSelectDisplay();
            return;
        }
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'casketstore') {
            let listPanel = itemTile.FindAncestor("id-popup-select-item-list");
            listPanel.OnItemActivated(itemid);
            _UpdateMultiSelectDisplay();
            return;
        }
        else if (SelectItemForCapability.oCapabilityInfo.capability === 'craft_souvenir') {
            _CapabilityCraftSouvenirAction(itemid, SelectItemForCapability.oCapabilityInfo.initialItemId);
        }
        ClosePopUp();
    }
    function SortIdsIntoToolAndItemID(id, initalId, fnWhatIsTool) {
        let bIdIsTool = fnWhatIsTool ? fnWhatIsTool(id) : InventoryAPI.IsTool(id);
        let toolId = bIdIsTool ? id : initalId;
        let itemID = bIdIsTool ? initalId : id;
        return {
            tool: toolId,
            item: itemID
        };
    }
    ;
    function _CapabilityCanStickerAction(idsToUse, bWorkshopItemPreview) {
        const workshopPreview = bWorkshopItemPreview ? 'true' : 'false';
        const elPanel = UiToolkitAPI.ShowCustomLayoutPopup('popup-inspect-' + idsToUse.item, 'file://{resources}/layout/popups/popup_capability_can_sticker.xml');
        let oSettings = {
            popup_panel: elPanel,
            item_id: idsToUse.item,
            tool_id: idsToUse.tool,
            work_type: 'can_sticker',
            is_workshop_preview: bWorkshopItemPreview
        };
        elPanel.Data().oSettings = oSettings;
    }
    ;
    function _CapabilityNameableAction(idsToUse) {
        const elPanel = UiToolkitAPI.ShowCustomLayoutPopup('popup-inspect-' + idsToUse.item, 'file://{resources}/layout/popups/popup_capability_nameable.xml');
        let oSettings = {
            item_id: idsToUse.item,
            tool_id: idsToUse.tool,
            work_type: 'nameable'
        };
        elPanel.Data().oSettings = oSettings;
    }
    ;
    function _CapabilityCanKeychainAction(idsToUse, bWorkshopItemPreview) {
        const workshopPreview = bWorkshopItemPreview ? 'true' : 'false';
        const elPanel = UiToolkitAPI.ShowCustomLayoutPopup('popup-inspect-' + idsToUse.item, 'file://{resources}/layout/popups/popup_capability_can_keychain.xml');
        let oSettings = {
            popup_panel: elPanel,
            tool_id: idsToUse.tool,
            item_id: idsToUse.item,
            work_type: 'can_keychain',
            is_workshop_preview: bWorkshopItemPreview
        };
        elPanel.Data().oSettings = oSettings;
    }
    ;
    function _CapabilityCraftSouvenirAction(itemid, umid) {
        if (InventoryAPI.GetItemStickerCount(itemid) > 0) {
            const elPanel = UiToolkitAPI.ShowCustomLayoutPopup('', 'file://{resources}/layout/popups/popup_capability_can_sticker.xml');
            let oSettings = {
                popup_panel: elPanel,
                item_id: itemid,
                remove_sticker_all_at_once: true,
                work_type: 'remove_sticker',
                umid_souvenir: umid
            };
            elPanel.Data().oSettings = oSettings;
        }
        else {
            const elPanel = UiToolkitAPI.ShowCustomLayoutPopup('popup-inspect-' + itemid, 'file://{resources}/layout/popups/popup_capability_can_keychain.xml');
            let oSettings = {
                item_id: itemid,
                tool_id: '',
                umid_souvenir: umid,
                work_type: 'craft_souvenir'
            };
            elPanel.Data().oSettings = oSettings;
        }
    }
    function _CapabilityWrapStickerAsKeychainAction(idsToUse) {
        const elPanel = UiToolkitAPI.ShowCustomLayoutPopup('popup-inspect-' + idsToUse.item, 'file://{resources}/layout/popups/popup_capability_can_keychain.xml');
        let oSettings = {
            item_id: idsToUse.item,
            tool_id: idsToUse.tool,
            work_type: 'can_wrap_sticker'
        };
        elPanel.Data().oSettings = oSettings;
    }
    ;
    function _CapabilityRemoveKeychainAction(idsToUse) {
        const elPanel = UiToolkitAPI.ShowCustomLayoutPopup('popup-inspect-' + idsToUse.item, 'file://{resources}/layout/popups/popup_capability_can_keychain.xml');
        let oSettings = {
            item_id: idsToUse.item,
            work_type: 'remove_keychain'
        };
        elPanel.Data().oSettings = oSettings;
    }
    ;
    function _CapabilityCanPatchAction(idsToUse) {
        const elPanel = UiToolkitAPI.ShowCustomLayoutPopup('popup-inspect-' + idsToUse.item, 'file://{resources}/layout/popups/popup_capability_can_patch.xml');
        let oSettings = {
            item_id: idsToUse.item,
            tool_id: idsToUse.tool,
            work_type: 'can_patch'
        };
        elPanel.Data().oSettings = oSettings;
    }
    ;
    function _CapabilityDecodableAction(idsToUse) {
        const elPanel = UiToolkitAPI.ShowCustomLayoutPopup('popup-inspect-' + idsToUse.item, 'file://{resources}/layout/popups/popup_capability_decodable.xml');
        let oSettings = {
            item_id: idsToUse.item,
            tool_id: idsToUse.tool,
            work_type: 'decodeable'
        };
        elPanel.Data().oSettings = oSettings;
    }
    ;
    function _CapabilityStatTrakSwapAction(capInfo, id) {
        if (InventoryAPI.IsTool(capInfo.initialItemId)) {
            const sWorkshop = false;
            $.DispatchEvent('CSGOPlaySoundEffect', 'tab_mainmenu_inventory', 'MOUSE');
            $.DispatchEvent('ShowSelectItemForCapabilityPopup', id, capInfo.initialItemId, capInfo.capability);
            ClosePopUp();
        }
        else {
            const elPanel = UiToolkitAPI.ShowCustomLayoutPopup('', 'file://{resources}/layout/popups/popup_capability_can_stattrack_swap.xml');
            let oSettings = {
                tool_id: capInfo.secondaryItemId,
                item_id: capInfo.initialItemId,
                stattrak_swap_second_item_id: id
            };
            elPanel.Data().oSettings = oSettings;
        }
    }
    ;
    function _CapabilityPutIntoCasketAction(idCasket, idItem, cap) {
        $.DispatchEvent('ContextMenuEvent', '');
        if (!cap) {
            $.DispatchEvent('HideSelectItemForCapabilityPopup');
            $.DispatchEvent('UIPopupButtonClicked', '');
            $.DispatchEvent('CapabilityPopupIsOpen', false);
        }
        if (InventoryAPI.GetItemAttributeValue(idCasket, 'modification date')) {
            UiToolkitAPI.ShowCustomLayoutPopupParameters('', 'file://{resources}/layout/popups/popup_casket_operation.xml', 'op=add' +
                (cap ? '&nextcapability=' + cap : '') +
                '&spinner=1' +
                '&casket_item_id=' + idCasket +
                '&subject_item_id=' + idItem);
        }
        else {
            const fauxNameTag = InventoryAPI.GetFauxItemIDFromDefAndPaintIndex(1200, 0);
            const elPanel = UiToolkitAPI.ShowCustomLayoutPopup('', 'file://{resources}/layout/popups/popup_capability_nameable.xml');
            let oSettings = {
                item_id: idCasket,
                tool_id: fauxNameTag,
                work_type: 'nameable',
                async_work_type_warning_text: '#popup_newcasket_warning'
            };
            elPanel.Data().oSettings = oSettings;
        }
    }
    ;
    function ProceedForMultiStatusCapabilityPopup() {
        let capability = SelectItemForCapability.oCapabilityInfo.capability;
        let count = _m_elItemList.selectedItemCount;
        let arrItemIDs = [];
        for (let i = 0; i < count; i++) {
            arrItemIDs.push(_m_elItemList.GetSelectedItemId(i).toString());
        }
        if (arrItemIDs.length <= 0)
            return;
        switch (capability) {
            case 'casketretrieve':
                {
                    let strItemIDs = arrItemIDs.join(",");
                    UiToolkitAPI.ShowCustomLayoutPopupParameters('', 'file://{resources}/layout/popups/popup_casket_operation.xml', 'op=remove' +
                        '&nextcapability=batch' +
                        '&spinner=1' +
                        '&casket_item_id=' + SelectItemForCapability.oCapabilityInfo.initialItemId +
                        '&subject_item_id=' + strItemIDs);
                    break;
                }
            case 'casketstore':
                {
                    let strItemIDs = arrItemIDs.join(",");
                    UiToolkitAPI.ShowCustomLayoutPopupParameters('', 'file://{resources}/layout/popups/popup_casket_operation.xml', 'op=add' +
                        '&nextcapability=batch' +
                        '&spinner=1' +
                        '&casket_item_id=' + SelectItemForCapability.oCapabilityInfo.initialItemId +
                        '&subject_item_id=' + strItemIDs);
                    break;
                }
        }
        ClosePopUp();
    }
    SelectItemForCapability.ProceedForMultiStatusCapabilityPopup = ProceedForMultiStatusCapabilityPopup;
    function _UpdateSelectItemForCapabilityPopup(capability, itemid, bSelected) {
        if (SelectItemForCapability.oCapabilityInfo.capability !== capability)
            return false;
        if (!itemid)
            return false;
        _UpdateMultiSelectDisplay();
        UpdateSort();
        return true;
    }
    {
        $.RegisterForUnhandledEvent("OnItemTileActivated", _OnItemTileActivated);
        $.RegisterForUnhandledEvent('UpdateSelectItemForCapabilityPopup', _UpdateSelectItemForCapabilityPopup);
    }
})(SelectItemForCapability || (SelectItemForCapability = {}));
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicG9wdXBfc2VsZWN0X2l0ZW1fZm9yX2NhcGFiaWxpdHkuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi8uLi8uLi9jb250ZW50L2NzZ28vcGFub3JhbWEvc2NyaXB0cy9wb3B1cHMvcG9wdXBfc2VsZWN0X2l0ZW1fZm9yX2NhcGFiaWxpdHkudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBLHFDQUFxQztBQUNyQyxtREFBbUQ7QUFDbkQsb0RBQW9EO0FBQ3BELGdEQUFnRDtBQUNoRCw4Q0FBOEM7QUFDOUMsc0NBQXNDO0FBRXRDLElBQVUsdUJBQXVCLENBK2pCaEM7QUEvakJELFdBQVUsdUJBQXVCO0lBRWhDLElBQUksS0FBSyxHQUFHLENBQUMsQ0FBQyxlQUFlLEVBQUUsQ0FBQztJQUNoQyxJQUFJLGFBQWEsR0FBSSxLQUFLLENBQUMscUJBQXFCLENBQUUsMkJBQTJCLENBQXlCLENBQUM7SUFXNUYsdUNBQWUsR0FBcUI7UUFDOUMsVUFBVSxFQUFFLEVBQUU7UUFDZCxhQUFhLEVBQUMsRUFBRTtRQUNoQixZQUFZLEVBQUUsS0FBSztRQUNuQixvQkFBb0IsRUFBRSxLQUFLO1FBQzNCLGNBQWMsRUFBRSxLQUFLO0tBQ3JCLENBQUM7SUFFRixTQUFnQixJQUFJO1FBRW5CLHdCQUFBLGVBQWUsQ0FBQyxhQUFhLEdBQUcsS0FBSyxDQUFDLGtCQUFrQixDQUFFLFFBQVEsRUFBRSxFQUFFLENBQUUsQ0FBQztRQUN6RSx3QkFBQSxlQUFlLENBQUMsZUFBZSxHQUFHLEtBQUssQ0FBQyxrQkFBa0IsQ0FBRSxpQkFBaUIsRUFBRSxFQUFFLENBQUUsQ0FBQztRQUNwRix3QkFBQSxlQUFlLENBQUMsb0JBQW9CLEdBQUksS0FBSyxDQUFDLGtCQUFrQixDQUFFLHNCQUFzQixFQUFFLE9BQU8sQ0FBRSxLQUFLLE1BQU0sQ0FBQyxDQUFDLENBQUMsSUFBSSxDQUFDLENBQUMsQ0FBQyxLQUFLLENBQUM7UUFDOUgsd0JBQUEsZUFBZSxDQUFDLFVBQVUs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