"use strict";
/// <reference path="csgo.d.ts" />
/// <reference path="common/licenseutil.ts" />
/// <reference path="common/icon.ts" />
/// <reference path="common/iteminfo.ts" />
/// <reference path="common/store_items.ts" />
/// <reference path="popups/popup_acknowledge_item.ts" />
/// <reference path="xpshop_track.ts" />
/// <reference path="itemtile_store.ts" />
/// <reference path="xpshop.ts" />
var MainMenuXpShop;
(function (MainMenuXpShop) {
    const _m_XpShopPanel = $.GetContextPanel();
    const m_passDefName = 'XpShopTicket1';
    const m_passId = InventoryAPI.GetFauxItemIDFromDefAndPaintIndex(InventoryAPI.GetItemDefinitionIndexFromDefinitionName(m_passDefName), 0);
    let m_displayStarted = false;
    let m_nTrack;
    let m_scheduleHandleRepeatCollage = null;
    function _Init() {
        if (!_ShouldShow()) {
            return;
        }
        $.GetContextPanel().FindChildInLayoutFile('id-btn-open-xpshop').SetPanelEvent('onactivate', () => {
            $.DispatchEvent('MainMenuGoToStore', 'id-store-nav-xpshop');
        });
        _GetXpShopItems();
    }
    function _GetXpShopItems() {
        m_nTrack = MissionsAPI.GetSeasonalOperationXpShopIndex();
        if (!m_nTrack || m_nTrack === 0) {
            _m_XpShopPanel.SetHasClass('hidden', true);
            return;
        }
        _SetUpTracks();
        if (!m_displayStarted) {
            _MakeStoreItemTiles(_GetItemsForDisplay());
            m_displayStarted = true;
        }
        _UpdateTileTags();
        _m_XpShopPanel.SetHasClass('hidden', false);
    }
    function _ShouldShow() {
        if (!MyPersonaAPI.IsConnectedToGC()) {
            _m_XpShopPanel.SetHasClass('hidden', true);
            return false;
        }
        let restrictions = LicenseUtil.GetCurrentLicenseRestrictions();
        if (restrictions) {
            _m_XpShopPanel.SetHasClass('hidden', true);
            return false;
        }
        return true;
    }
    function _SetUpTracks() {
        let bHasPrime = FriendsListAPI.GetFriendPrimeEligible(MyPersonaAPI.GetXuid());
        AcknowledgeItems.GetItemsByType([m_passDefName], true);
        InventoryAPI.SetInventorySortAndFilters('inv_sort_age', false, 'item_definition:' + m_passDefName, '', '');
        let nPass = bHasPrime ? InventoryAPI.GetInventoryCount() : 0;
        let passIndex = 0;
        let oXpShopTrackProgress = InventoryAPI.GetCacheTypeElementJSOByIndex('XpShop', 0);
        const elTracksContainer = $.GetContextPanel().FindChildInLayoutFile('id-tracks-container');
        const elBalance = $.GetContextPanel().FindChildInLayoutFile('id-balance');
        const elUpsell = $.GetContextPanel().FindChildInLayoutFile('id-upsell');
        const elTitle = $.GetContextPanel().FindChildInLayoutFile('id-xpshop-title');
        elTracksContainer.SetDialogVariableInt('max-stars', StoreAPI.GetXpShopMaxTrackLevel());
        const bHasXpShopTracksOrBalance = oXpShopTrackProgress && (oXpShopTrackProgress.xp_tracks.length > 0 || oXpShopTrackProgress.redeemable_balance > 0);
        if (nPass > 0 || bHasXpShopTracksOrBalance) {
            elTracksContainer.visible = true;
            elTitle.visible = true;
            elBalance.visible = false;
            elUpsell.visible = false;
            let numVisiblePassesOrTracks = 0;
            let elParent = $.GetContextPanel().FindChildInLayoutFile('id-tracks');
            for (let i = 0; i < StoreAPI.GetXpShopMaxTracks(); i++) {
                let elTrack = elParent.FindChildInLayoutFile('id-xpshop_track_' + i);
                if (!elTrack) {
                    elTrack = $.CreatePanel('Panel', elParent, 'id-xpshop_track_' + i);
                    elTrack.BLoadLayoutSnippet('mainmenu-shop-ticket');
                    elTrack.FindChildInLayoutFile('id-mainmenu-xpshop-track-progress').BLoadLayout('file://{resources}/layout/xpshop_track.xml', false, false);
                }
                let elTrackProgress = elTrack.FindChildInLayoutFile('id-mainmenu-xpshop-track-progress');
                let elPass = elTrack.FindChildInLayoutFile('id-mainmenu-xpshop-pass');
                let oSettings;
                if (oXpShopTrackProgress && oXpShopTrackProgress.xp_tracks[i]) {
                    oSettings = {
                        xpshop_track_frame_panel: elTrack,
                        xpshop_track_value: parseInt(oXpShopTrackProgress.xp_tracks[i]),
                    };
                    XpShopTrack.XpShopInit(oSettings);
                    elTrack.visible = true;
                    elTrackProgress.visible = true;
                    elPass.visible = false;
                    ++numVisiblePassesOrTracks;
                }
                else if (nPass > 0 && passIndex < nPass) {
                    passIndex++;
                    oSettings = {
                        xpshop_track_frame_panel: elTrack,
                        xpshop_track_value: 0,
                    };
                    XpShopTrack.XpShopInit(oSettings);
                    elTrackProgress.visible = false;
                    elPass.visible = true;
                    elPass.SetHasClass('small-passes', nPass > 2 ? true : false);
                    elTrack.visible = true;
                    ++numVisiblePassesOrTracks;
                }
                else {
                    elTrack.visible = false;
                }
            }
            if (oXpShopTrackProgress && oXpShopTrackProgress.redeemable_balance !== undefined) {
                elBalance.SetDialogVariableInt('redeemable-points', oXpShopTrackProgress.redeemable_balance);
                elBalance.Data().balance = oXpShopTrackProgress.redeemable_balance;
                elBalance.visible = true;
            }
            if (!numVisiblePassesOrTracks) {
                elUpsell.visible = true;
                elTracksContainer.visible = false;
            }
        }
        else {
            elTracksContainer.visible = false;
            elBalance.visible = false;
            elUpsell.visible = true;
            elTitle.visible = false;
            elUpsell.FindChildInLayoutFile('id-upsell-pass-image').itemid = m_passId;
        }
    }
    function _UpdateTileTag(elTile) {
        const limited_until = elTile.Data().limited_until;
        if (!limited_until) {
            elTile.SwitchClass('tag', elTile.Data().is_new ? 'tag-new' : '');
            return;
        }
        let numDaysRemaining = StoreAPI.GetSecondsUntilTimestamp(parseInt(limited_until));
        numDaysRemaining = Math.floor(numDaysRemaining / (24 * 3600));
        elTile.SetDialogVariableInt('daysremaining', numDaysRemaining);
        const strTimer = '#SFUI_Store_Offer_Short_Days_Remaining' +
            ((numDaysRemaining > 0) ? '' : '_last') +
            (elTile.Data().bidding_cycle ? '_bid:f' : '_claim:f');
        elTile.SetDialogVariable('limitedtimeleft', $.Localize(strTimer, elTile));
        elTile.SwitchClass('tag', 'tag-limited');
    }
    function _UpdateTileTags() {
        const elCarousel = $.GetContextPanel().FindChildInLayoutFile('id-mainmenu-xpshop-carousel');
        elCarousel.Children().forEach(elTile => _UpdateTileTag(elTile));
    }
    let m_tilePreviouslyUpdated = null;
    function _GetItemsForDisplay() {
        let nCount = MissionsAPI.GetSeasonalOperationRedeemableGoodsCount(m_nTrack);
        let aXpShopItems = [];
        if (nCount < 1) {
            return [];
        }
        for (let i = 0; i < nCount; i++) {
            const ShopEntry = {
                item_name: MissionsAPI.GetSeasonalOperationRedeemableGoodsSchema(m_nTrack, i, 'item_name'),
                lootlist: [],
                ui_show_new_tag: MissionsAPI.GetSeasonalOperationRedeemableGoodsSchema(m_nTrack, i, 'ui_show_new_tag'),
                limited_until: MissionsAPI.GetSeasonalOperationRedeemableGoodsSchema(m_nTrack, i, 'limited_until'),
                bidding_cycle: MissionsAPI.GetSeasonalOperationRedeemableGoodsSchema(m_nTrack, i, 'bidding_cycle')
            };
            const isNew = XpShop.ShouldShowNewTagForShopEntry(ShopEntry);
            _GetLootListForReward(ShopEntry.item_name).forEach(itemId => {
                aXpShopItems.push({
                    item_name: InventoryAPI.GetItemName(itemId),
                    itemId: itemId,
                    ui_show_new_tag: isNew,
                    limited_until: ShopEntry.limited_until,
                    bidding_cycle: ShopEntry.bidding_cycle
                });
            });
        }
        const limitedItems = aXpShopItems.filter(item => item.limited_until);
        const newItems = aXpShopItems.filter(item => !item.limited_until && item.ui_show_new_tag);
        const oldItems = aXpShopItems.filter(item => !item.limited_until && !item.ui_show_new_tag);
        const numItemsInCarousel = 12;
        const nMaxFeaturedItems = Math.round(.6 * numItemsInCarousel);
        const aLimited = _GetRandomSample(limitedItems, nMaxFeaturedItems);
        const aNew = _GetRandomSample(newItems, nMaxFeaturedItems - aLimited.length);
        const aOld = _GetRandomSample(oldItems, numItemsInCarousel - aLimited.length - aNew.length);
        const aShuffleItems = [...aLimited, ...aNew, ...aOld];
        return aShuffleItems;
    }
    function _GetRandomSample(items, sampleSize = 10) {
        const size = Math.min(sampleSize, items.length);
        const copy = [...items];
        for (let i = 0; i < size; i++) {
            const randomIndex = i + Math.floor(Math.random() * (copy.length - i));
            [copy[i], copy[randomIndex]] = [copy[randomIndex], copy[i]];
        }
        return copy.slice(0, size);
    }
    function _GetLootListForReward(rewardId) {
        if (rewardId.startsWith('crate_')) {
            let nDefinitionIndex = InventoryAPI.GetItemDefinitionIndexFromDefinitionName(rewardId);
            let idCrate = InventoryAPI.GetFauxItemIDFromDefAndPaintIndex(nDefinitionIndex, 0);
            return [idCrate];
        }
        var count = InventoryAPI.GetLootListItemsCount(rewardId);
        var itemsList = [];
        if (!count) {
            itemsList.push(rewardId);
        }
        else {
            for (var i = 0; i < count; i++) {
                var itemId = InventoryAPI.GetLootListItemIdByIndex(rewardId, i);
                itemsList.push(itemId);
            }
        }
        return itemsList;
    }
    ;
    function _MakeStoreItemTiles(aItemsList) {
        let elParent = $.GetContextPanel().FindChildInLayoutFile('id-mainmenu-xpshop-carousel');
        for (let i = 0; i < aItemsList.length; i++) {
            let elTile = elParent.FindChildInLayoutFile('id-mainmenu-xpshop-store-tile' + aItemsList[i].itemId);
            if (!elTile) {
                elTile = $.CreatePanel('Panel', elParent, 'id-mainmenu-xpshop-store-tile' + aItemsList[i].itemId);
                elTile.BLoadLayoutSnippet('mainmenu-xpshop-itemtile');
                elTile.FindChildInLayoutFile('id-item-image').itemid = aItemsList[i].itemId;
                const setName = ItemInfo.GetSet(aItemsList[i].itemId);
                const SetImage = elTile.FindChildInLayoutFile('id-item-set-image');
                IconUtil.SetupFallbackItemSetIcon(SetImage, setName);
                IconUtil.SetItemSetSVGImage(SetImage, setName);
            }
            elTile.Data().is_new = aItemsList[i].ui_show_new_tag;
            elTile.Data().limited_until = aItemsList[i].limited_until;
            elTile.Data().bidding_cycle = aItemsList[i].bidding_cycle;
        }
    }
    function _UpdateTile() {
        if (GameStateAPI.IsLocalPlayerPlayingMatch() || !_ShouldShow()) {
            return;
        }
        _GetXpShopItems();
    }
    {
        _Init();
        $.RegisterForUnhandledEvent('PanoramaComponent_MyPersona_GcLogonNotificationReceived', _Init);
        $.RegisterForUnhandledEvent('PanoramaComponent_MyPersona_UpdateConnectionToGC', _Init);
        $.RegisterForUnhandledEvent('PanoramaComponent_Store_PriceSheetChanged', _Init);
        $.RegisterForUnhandledEvent('PanoramaComponent_MyPersona_InventoryUpdated', _UpdateTile);
        $.RegisterForUnhandledEvent('CSGOShowMainMenu', _UpdateTile);
    }
})(MainMenuXpShop || (MainMenuXpShop = {}));
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibWFpbm1lbnVfeHBzaG9wX3RpbGUuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi8uLi9jb250ZW50L2NzZ28vcGFub3JhbWEvc2NyaXB0cy9tYWlubWVudV94cHNob3BfdGlsZS50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUEsa0NBQWtDO0FBQ2xDLDhDQUE4QztBQUM5Qyx1Q0FBdUM7QUFDdkMsMkNBQTJDO0FBQzNDLDhDQUE4QztBQUM5Qyx5REFBeUQ7QUFDekQsd0NBQXdDO0FBQ3hDLDBDQUEwQztBQUMxQyxrQ0FBa0M7QUFFbEMsSUFBVSxjQUFjLENBMFd2QjtBQTFXRCxXQUFVLGNBQWM7SUFFdkIsTUFBTSxjQUFjLEdBQUcsQ0FBQyxDQUFDLGVBQWUsRUFBRSxDQUFDO0lBQzNDLE1BQU0sYUFBYSxHQUFHLGVBQWUsQ0FBQztJQUN0QyxNQUFNLFFBQVEsR0FBRyxZQUFZLENBQUMsaUNBQWlDLENBQUUsWUFBWSxDQUFDLHdDQUF3QyxDQUFDLGFBQWEsQ0FBQyxFQUFFLENBQUMsQ0FBRSxDQUFDO0lBQzNJLElBQUksZ0JBQWdCLEdBQVcsS0FBSyxDQUFDO0lBQ3JDLElBQUksUUFBZSxDQUFDO0lBQ3BCLElBQUksNkJBQTZCLEdBQWtCLElBQUksQ0FBQztJQW9CeEQsU0FBUyxLQUFLO1FBSWIsSUFBSSxDQUFDLFdBQVcsRUFBRSxFQUNsQjtZQUNDLE9BQU87U0FDUDtRQUVELENBQUMsQ0FBQyxlQUFlLEVBQUUsQ0FBQyxxQkFBcUIsQ0FBRSxvQkFBb0IsQ0FBRSxDQUFDLGFBQWEsQ0FBRSxZQUFZLEVBQUUsR0FBRSxFQUFFO1lBQ2xHLENBQUMsQ0FBQyxhQUFhLENBQUUsbUJBQW1CLEVBQUUscUJBQXFCLENBQUUsQ0FBQztRQUMvRCxDQUFDLENBQUMsQ0FBQztRQUVILGVBQWUsRUFBRSxDQUFDO0lBQ25CLENBQUM7SUFFRCxTQUFTLGVBQWU7UUFFdkIsUUFBUSxHQUFJLFdBQVcsQ0FBQywrQkFBK0IsRUFBRSxDQUFDO1FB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