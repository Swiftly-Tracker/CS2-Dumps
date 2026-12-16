"use strict";
/// <reference path="csgo.d.ts" />
/// <reference path="common/licenseutil.ts" />
/// <reference path="generated/items_event_current_generated_store.d.ts" />
/// <reference path="generated/items_event_current_generated_store.ts" />
/// <reference path="common/major_store_prices.ts" />
var MainMenuMajorTile;
(function (MainMenuMajorTile) {
    const _m_cp = $.GetContextPanel();
    const _m_aTiles = [];
    const CHAMPION_COUNT = 3;
    const SALE_MIN_RARITY = 5;
    let _m_bBuiltForSale = null;
    function _UpdateVisibility() {
        const bVisible = MyPersonaAPI.IsConnectedToGC()
            && !LicenseUtil.GetCurrentLicenseRestrictions()
            && g_ActiveTournamentInfo.active;
        _m_cp.SetHasClass('hidden', !bVisible);
        if (bVisible) {
            StoreAPI.VolatileShopSubscribe(g_ActiveTournamentInfo.itemid_dynamic_stickers, false);
            if (MajorStorePrices.HasChampionStickers()) {
                StoreAPI.VolatileShopSubscribe(g_ActiveTournamentInfo.itemid_champion_stickers, false);
            }
        }
    }
    function _FillCarousel(bOnSale) {
        const elCarousel = _m_cp.FindChildInLayoutFile('id-major-mini-store-carousel');
        elCarousel.RemoveAndDeleteChildren();
        _m_aTiles.length = 0;
        const nMinRarity = bOnSale ? SALE_MIN_RARITY : 0;
        const aChampions = MajorStorePrices.HasChampionStickers() ? MajorStorePrices.PickChampionStickers(CHAMPION_COUNT, nMinRarity) : [];
        const aTeams = MajorStorePrices.GetTopTeams().map(team => MajorStorePrices.PickTeamSticker(team, nMinRarity));
        MajorStorePrices.Shuffle([...aChampions, ...aTeams])
            .filter(itemId => itemId !== '')
            .forEach((itemId, i) => {
            const elTile = $.CreatePanel('Button', elCarousel, 'id-mini-store-tile-' + i);
            elTile.BLoadLayoutSnippet('major-shop-item');
            elTile.hittest = false;
            elTile.FindChildInLayoutFile('id-item-image').itemid = itemId;
            _m_aTiles.push({ elTile, itemId });
        });
    }
    function _UpdatePrices() {
        const range = MajorStorePrices.GetStickerPriceRange();
        if (range.high === 0) {
            return;
        }
        const bOnSale = range.maxDiscountPct > 0;
        if (bOnSale !== _m_bBuiltForSale) {
            _FillCarousel(bOnSale);
            _m_bBuiltForSale = bOnSale;
        }
        _m_aTiles.forEach(({ elTile, itemId }) => {
            const price = MajorStorePrices.GetItemPrice(itemId);
            MajorStorePrices.SetPriceOnPanel(elTile, price);
            elTile.SetHasClass('has-price', MajorStorePrices.GetEffectivePrice(price) > 0);
        });
    }
    function _ShowRealPrices(bShow) {
        _m_aTiles.forEach(({ elTile, itemId }) => {
            if (bShow) {
                MajorStorePrices.ShowRealPrice(elTile, MajorStorePrices.GetItemPrice(itemId));
            }
            else {
                MajorStorePrices.HideRealPrice(elTile);
            }
        });
    }
    function _OpenMajorHub() {
        UiToolkitAPI.ShowCustomLayoutPopupParameters('id-popup-major-hub', 'file://{resources}/layout/popups/popup_major_hub.xml', 'eventid=' + g_ActiveTournamentInfo.eventid);
    }
    {
        const elBtn = _m_cp.FindChildInLayoutFile('id-img-open-major-hub');
        elBtn.SetPanelEvent('onactivate', _OpenMajorHub);
        elBtn.SetPanelEvent('onmouseover', () => _ShowRealPrices(true));
        elBtn.SetPanelEvent('onmouseout', () => _ShowRealPrices(false));
        _m_cp.FindChildInLayoutFile('id-major-promo-image').SetImage('file://{images}/tournaments/backgrounds/pickem_mainmenu_promo_' + g_ActiveTournamentInfo.eventid + '.psd');
        _m_cp.style.backgroundImage = 'url( "file://{images}/tournaments/backgrounds/pickem_mainmenu_bg_' + g_ActiveTournamentInfo.eventid + '.psd" )';
        _m_cp.style.backgroundSize = '100% auto';
        _m_cp.style.backgroundPosition = '100% 100%';
        _m_cp.style.backgroundRepeat = 'no-repeat';
        _UpdateVisibility();
        _UpdatePrices();
        $.RegisterForUnhandledEvent('PanoramaComponent_MyPersona_GcLogonNotificationReceived', _UpdateVisibility);
        $.RegisterForUnhandledEvent('PanoramaComponent_MyPersona_UpdateConnectionToGC', _UpdateVisibility);
        $.RegisterForUnhandledEvent('PanoramaComponent_Store_PriceSheetChanged', _UpdatePrices);
        $.RegisterForUnhandledEvent('PanoramaComponent_Store_VolatileShopSubscribe', _UpdatePrices);
    }
})(MainMenuMajorTile || (MainMenuMajorTile = {}));
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoibWFpbm1lbnVfbWFqb3JfdGlsZS5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uL2NvbnRlbnQvY3Nnby9wYW5vcmFtYS9zY3JpcHRzL21haW5tZW51X21ham9yX3RpbGUudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBLGtDQUFrQztBQUNsQyw4Q0FBOEM7QUFDOUMsMkVBQTJFO0FBQzNFLHlFQUF5RTtBQUN6RSxxREFBcUQ7QUFFckQsSUFBVSxpQkFBaUIsQ0ErSDFCO0FBL0hELFdBQVUsaUJBQWlCO0lBRTFCLE1BQU0sS0FBSyxHQUFHLENBQUMsQ0FBQyxlQUFlLEVBQUUsQ0FBQztJQUNsQyxNQUFNLFNBQVMsR0FBMEMsRUFBRSxDQUFDO0lBRTVELE1BQU0sY0FBYyxHQUFHLENBQUMsQ0FBQztJQUV6QixNQUFNLGVBQWUsR0FBRyxDQUFDLENBQUM7SUFHMUIsSUFBSSxnQkFBZ0IsR0FBbUIsSUFBSSxDQUFDO0lBRTVDLFNBQVMsaUJBQWlCO1FBR3pCLE1BQU0sUUFBUSxHQUFHLFlBQVksQ0FBQyxlQUFlLEVBQUU7ZUFDM0MsQ0FBQyxXQUFXLENBQUMsNkJBQTZCLEVBQUU7ZUFDNUMsc0JBQXNCLENBQUMsTUFBTSxDQUFDO1FBRWxDLEtBQUssQ0FBQyxXQUFXLENBQUUsUUFBUSxFQUFFLENBQUMsUUFBUSxDQUFFLENBQUM7UUFDekMsSUFBSyxRQUFRLEVBQ2I7WUFFQyxRQUFRLENBQUMscUJBQXFCLENBQUUsc0JBQXNCLENBQUMsdUJBQXVCLEVBQUUsS0FBSyxDQUFFLENBQUM7WUFDeEYsSUFBSyxnQkFBZ0IsQ0FBQyxtQkFBbUIsRUFBRSxFQUMzQztnQkFDQyxRQUFRLENBQUMscUJBQXFCLENBQUUsc0JBQXNCLENBQUMsd0JBQXdCLEVBQUUsS0FBSyxDQUFFLENBQUM7YUFDekY7U0FDRDtJQUNGLENBQUM7SUFJRCxTQUFTLGFBQWEsQ0FBRyxPQUFnQjtRQUV4QyxNQUFNLFVBQVUsR0FBRyxLQUFLLENBQUMscUJBQXFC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