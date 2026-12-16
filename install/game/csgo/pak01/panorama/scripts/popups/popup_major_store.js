"use strict";
/// <reference path="../csgo.d.ts" />
/// <reference path="../common/licenseutil.ts" />
/// <reference path="../common/eventutil.ts" />
/// <reference path="../common/store_items.ts" />
/// <reference path="../common/shopping_cart.ts" />
/// <reference path="../common/add_major_tokens_anim.ts" />
/// <reference path="../common/formattext.ts" />
/// <reference path="../generated/items_event_current_generated_store.d.ts" />
/// <reference path="../generated/items_event_current_generated_store.ts" />
/// <reference path="../popups/popup_acknowledge_item.ts" />
/// <reference path="../itemtile_store.ts" />
/// <reference path="../common/major_store_prices.ts" />
var PopupMajorStore;
(function (PopupMajorStore) {
    const defidxStickerItem = InventoryAPI.GetItemDefinitionIndexFromDefinitionName('sticker');
    const defidxKeyChainItem = InventoryAPI.GetItemDefinitionIndexFromDefinitionName('keychain');
    function State(cp) {
        return cp.Data();
    }
    function _EffectivePrice(item) {
        return MajorStorePrices.GetEffectivePrice(item);
    }
    function _CompareById(a, b) {
        const aId = a.rawId ?? a.kc_highlight ?? a.itemId;
        const bId = b.rawId ?? b.kc_highlight ?? b.itemId;
        return aId < bId ? -1 : (aId > bId ? 1 : 0);
    }
    const NAV_TAB_NONE = '';
    const VIEW_TEAMS = 'id-major-store-teams';
    const VIEW_LIST = 'id-major-store-list';
    const VIEW_TEAM = 'id-major-store-team';
    const VIEW_CHARMS = 'id-major-store-keychains';
    const SNIPPET_STICKER_TILE = 'sticker-tile';
    const SNIPPET_KEYCHAIN_TILE = 'keychain-tile';
    const TEAM_GRID_RARITIES = [6, 5, 4, 3];
    const FEATURED_TEAM_COUNT = 10;
    const FEATURED_PAGE_COUNT = 15;
    const FEATURED_CHAMPION_COUNT = 3;
    const SORT_OPTIONS = {
        'price-high-low': (a, b) => _EffectivePrice(b) - _EffectivePrice(a),
        'price-low-high': (a, b) => _EffectivePrice(a) - _EffectivePrice(b),
        'name': (a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()),
    };
    const SORT_DEFAULT = 'price-high-low';
    const SEARCH_DEBOUNCE_HANDLE = 'textDebounceTimeoutHandle';
    let m_activeMain = null;
    let m_activeTabKey = '';
    const m_overlayStack = [];
    let m_aTeamGridCells = [];
    let m_aTeamGridLines = [];
    let m_bSyncingNavTabs = false;
    const STORE_NAV_TABS = [
        {
            key: 'team',
            btnId: 'id-major-store-nav-team',
            isAvailable: () => true,
            show: (cp) => _ShowMainPanel(cp, VIEW_TEAMS),
        },
        {
            key: 'champions',
            btnId: 'id-major-store-nav-champions',
            isAvailable: (cp) => State(cp).aFlatStickersData.some(s => s.champion),
            show: (cp) => _ShowList(cp, _ChampionsListSource(cp)),
        },
        {
            key: 'event',
            btnId: 'id-major-store-nav-event',
            isAvailable: (cp) => State(cp).aFlatStickersData.some(s => s.isOrg),
            show: (cp) => _ShowList(cp, _EventListSource(cp)),
        },
        {
            key: 'charms',
            btnId: 'id-major-store-nav-charms',
            isAvailable: (cp) => State(cp).aFlatKeyChainData.length > 1,
            show: (cp) => _ShowMainPanel(cp, VIEW_CHARMS),
        },
    ];
    const STORE_VIEWS = [
        {
            id: VIEW_TEAMS,
            onShow: (cp) => _SetUpTeamsHome(cp),
            onRefresh: (cp) => _SetUpTeamsHome(cp),
        },
        {
            id: VIEW_LIST,
            rebuildIfActive: true,
            onShow: (cp) => _UpdateItemsList(cp, false),
            onRefresh: (cp, bDisableScroll) => _UpdateItemsList(cp, bDisableScroll),
        },
        {
            id: VIEW_TEAM,
            onShow: (cp) => _BuildTeamGrid(cp),
            onRefresh: (cp) => _RefreshTeamGrid(cp),
        },
        {
            id: VIEW_CHARMS,
            onShow: (cp) => _SetUpKeyChainsPage(cp),
            onRefresh: (cp) => _SetUpKeyChainsPage(cp),
        },
    ];
    function ClosePopup() {
        const cp = $.GetContextPanel();
        cp.SetReadyForDisplay(false);
        CancelRefreshSubscription(cp);
        const state = State(cp);
        const loadHandle = state.loadDataTimeoutHandler;
        if (loadHandle) {
            $.CancelScheduled(loadHandle);
            state.loadDataTimeoutHandler = null;
        }
        if (jsTooltipDelayHandle) {
            $.CancelScheduled(jsTooltipDelayHandle);
            jsTooltipDelayHandle = null;
        }
        const searchHandle = cp.Data()[SEARCH_DEBOUNCE_HANDLE];
        if (searchHandle) {
            $.CancelScheduled(searchHandle);
            cp.Data()[SEARCH_DEBOUNCE_HANDLE] = null;
        }
        if (state.jsCallbackHandles) {
            state.jsCallbackHandles.forEach((h) => UiToolkitAPI.UnregisterJSCallback(h));
            state.jsCallbackHandles = [];
        }
        UiToolkitAPI.HideTextTooltip();
        UiToolkitAPI.HideTitleTextTooltip();
        $.DispatchEvent('CSGOPlaySoundEffect', 'inventory_inspect_close', 'MOUSE');
        $.DispatchEvent('UIPopupButtonClicked', '');
        $.DispatchEvent('ContextMenuEvent', '');
    }
    PopupMajorStore.ClosePopup = ClosePopup;
    function _TrackJSCallback(cp, handle) {
        if (!State(cp).jsCallbackHandles)
            State(cp).jsCallbackHandles = [];
        State(cp).jsCallbackHandles.push(handle);
        return handle;
    }
    function ReadyForDisplay() {
        if (!MyPersonaAPI.IsConnectedToGC()) {
            ClosePopup();
            return;
        }
        let eventId = g_ActiveTournamentInfo.eventid ? g_ActiveTournamentInfo.eventid : -1;
        if (eventId < 0) {
            ClosePopup();
            return;
        }
        const cp = $.GetContextPanel();
        State(cp).aFlatStickersData = [];
        State(cp).aFlatKeyChainData = [];
        State(cp).searchCache = null;
        _SubscribeForAllTournamentItems();
    }
    function Init() {
        let cp = $.GetContextPanel();
        if (!MyPersonaAPI.IsConnectedToGC()) {
            ClosePopup();
            return;
        }
        let eventId = g_ActiveTournamentInfo.eventid ? g_ActiveTournamentInfo.eventid : -1;
        if (eventId < 0) {
            ClosePopup();
            return;
        }
        cp.FindChildInLayoutFile('id-major-store-container').style.backgroundImage =
            'url( "file://{images}/tournaments/backgrounds/pickem_bg_' + eventId + '.psd" )';
        State(cp).arrAwaitingPricesheets = [];
        if (!MissionsAPI.GetSeasonalOperationFauxCreditsCost(g_ActiveTournamentInfo.credits_id, InventoryAPI.GetFauxItemIDFromDefAndPaintIndex(defidxStickerItem, g_ActiveTournamentInfo.stickerids[0])))
            State(cp).arrAwaitingPricesheets.push(g_ActiveTournamentInfo.itemid_dynamic_stickers);
        if (!MissionsAPI.GetSeasonalOperationFauxCreditsCost(g_ActiveTournamentInfo.credits_id, g_ActiveTournamentDynamicSouvenirFaux))
            State(cp).arrAwaitingPricesheets.push(g_ActiveTournamentInfo.itemid_dynamic_souvenirs);
        let nStickerIdChampion = 0;
        g_ActiveTournamentTeams.forEach((tt) => {
            tt.champions.forEach((tcp) => {
                if (tcp.stickerids.length > 0)
                    nStickerIdChampion = tcp.stickerids[0];
            });
        });
        if (nStickerIdChampion && !MissionsAPI.GetSeasonalOperationFauxCreditsCost(g_ActiveTournamentInfo.credits_id, InventoryAPI.GetFauxItemIDFromDefAndPaintIndex(defidxStickerItem, nStickerIdChampion)))
            State(cp).arrAwaitingPricesheets.push(g_ActiveTournamentInfo.itemid_champion_stickers);
        g_ActiveTournamentHighlights.forEach((thg) => {
            if (!MissionsAPI.GetSeasonalOperationFauxCreditsCost(g_ActiveTournamentInfo.credits_id, InventoryAPI.GetFauxItemIDFromDefAndPaintIndex(defidxKeyChainItem, thg.highlights[0].kc_highlight)))
                State(cp).arrAwaitingPricesheets.push(thg.itemid_dynamic_shop);
        });
        if (!State(cp).loadDataTimeoutHandler && (State(cp).arrAwaitingPricesheets.length > 0)) {
            $.GetContextPanel().SetHasClass('data-loading', true);
            _PushOverlay(cp, 'id-major-store-loading');
            State(cp).loadDataTimeoutHandler = $.Schedule(5, () => {
                UiToolkitAPI.ShowGenericPopupOk($.Localize('#SFUI_SteamConnectionErrorTitle'), $.Localize('#SFUI_Steam_Error_LinkUnexpected'), '', () => $.DispatchEvent('HideContentPanel'));
                ClosePopup();
            });
            return;
        }
        cp.FindChildInLayoutFile('id-major-store-container').AddBlurPanel(cp.FindChildInLayoutFile('id-major-store-loading'));
        cp.FindChildInLayoutFile('id-major-store-container-inner').AddClass('show');
        _UpdateStickerData(cp);
        _UpdateKeyChainsData(cp);
        _SetUpTitleBar(cp, eventId);
        _SetUpTeamsBanner(cp);
        _VariousButtonActionsAndEvents(cp);
        _SetUpStoreNavTabs(cp);
        if (!State(cp).aFeaturedPicks || State(cp).aFeaturedPicks.length < 1)
            State(cp).aFeaturedPicks = _PickFeatured();
        _ShowTab(cp, 'team');
        _UpdateBalance(cp);
        ShoppingCart.cart.subscribeToUpdates(cp, 'cart-counter', () => {
            const numItems = ShoppingCart.cart.getTotalItems();
            cp.SetDialogVariableInt('cart-count', numItems);
            cp.SetDialogVariableInt('cart-value', ShoppingCart.cart.getTotalPrice());
            cp.FindChildInLayoutFile('id-major-store-cart-info').SetHasClass('show', numItems > 0);
            cp.FindChildInLayoutFile('id-major-store-cart-info').TriggerClass('update-count');
        });
    }
    PopupMajorStore.Init = Init;
    function OnVolatileShopSubscribe(nContainerDef, bNewPricesParsed, cp) {
        const loadHandle = State(cp).loadDataTimeoutHandler;
        if (loadHandle) {
            const state = State(cp);
            state.arrAwaitingPricesheets = state.arrAwaitingPricesheets.filter((xx) => xx != nContainerDef);
            if (state.arrAwaitingPricesheets.length > 0) {
                return;
            }
            $.CancelScheduled(loadHandle);
            state.loadDataTimeoutHandler = null;
            _PopOverlay();
            Init();
            return;
        }
        RefreshSubscription(cp);
        if (bNewPricesParsed) {
            if (nContainerDef == g_ActiveTournamentInfo.itemid_dynamic_stickers ||
                nContainerDef == g_ActiveTournamentInfo.itemid_dynamic_souvenirs ||
                nContainerDef == g_ActiveTournamentInfo.itemid_champion_stickers) {
                _UpdateStickerData(cp);
            }
            else if (g_ActiveTournamentDynamicContainers.includes(nContainerDef)) {
                _UpdateKeyChainsData(cp);
            }
            _UpdateVisiblePanel(cp, true);
            ShoppingCart.cart.syncPrices((itemId) => {
                const item = _FindItemById(cp, itemId);
                return item ? _EffectivePrice(item) : undefined;
            });
        }
    }
    function _FindItemById(cp, itemId) {
        const state = State(cp);
        return state.aFlatStickersData.find(i => i.itemId === itemId)
            ?? state.aFlatKeyChainData.find(i => i.itemId === itemId);
    }
    function _UpdateVisiblePanel(cp, bDisableScroll = false) {
        _ActiveView()?.onRefresh?.(cp, bDisableScroll);
    }
    function _SubscribeForAllTournamentItems() {
        g_ActiveTournamentDynamicContainers.forEach((id) => StoreAPI.VolatileShopSubscribe(id, true));
    }
    function RefreshSubscription(cp) {
        if (!cp || !cp.IsValid())
            return;
        CancelRefreshSubscription(cp);
        _SubscribeForAllTournamentItems();
        State(cp).refreshSubscriptionHandle = $.Schedule(150, () => RefreshSubscription(cp));
    }
    PopupMajorStore.RefreshSubscription = RefreshSubscription;
    function CancelRefreshSubscription(cp) {
        const handle = State(cp).refreshSubscriptionHandle;
        if (handle) {
            $.CancelScheduled(handle);
            State(cp).refreshSubscriptionHandle = null;
        }
    }
    PopupMajorStore.CancelRefreshSubscription = CancelRefreshSubscription;
    function _UpdateStickerData(cp) {
        _BuildStickerData(State(cp).aFlatStickersData);
        State(cp).searchCache = null;
    }
    function _BuildStickerData(target) {
        const map = MapDataById(target);
        const add = (oData) => _UpdateWithCurrentData(target, map.get(oData.rawId), oData, _GetStickerData);
        g_ActiveTournamentTeams.forEach(team => {
            team.stickerids.forEach(id => add({ rawId: id, isPlayer: false, isOrg: false, teamId: team.teamid, team: team.team, isChampion: false }));
            team.players.forEach(player => player.stickerids.forEach(id => add({ rawId: id, isPlayer: true, isOrg: false, teamId: team.teamid, team: team.team, playerCode: player.code, playerNick: player.nick, isChampion: false })));
            team.champions.forEach(player => player.stickerids.forEach(id => add({ rawId: id, isPlayer: true, isOrg: false, teamId: team.teamid, team: team.team, playerCode: player.code, playerNick: player.nick, isChampion: true })));
        });
        g_ActiveTournamentInfo.stickerids.forEach(id => add({ rawId: id, isPlayer: false, isOrg: true, playerCode: g_ActiveTournamentInfo.location + ' ' + g_ActiveTournamentInfo.organization }));
    }
    function _UpdateKeyChainsData(cp) {
        const highlights = g_ActiveTournamentHighlights;
        const mapKeyChains = MapDataById(State(cp).aFlatKeyChainData);
        State(cp).searchCache = null;
        highlights.forEach(group => {
            group.highlights.forEach(kc => {
                const oData = {
                    group_id: group.group_id,
                    itemid_dynamic_shop: group.itemid_dynamic_shop,
                    stage: group.stage,
                    kc_highlight: kc.kc_highlight,
                    teamid1: kc.teamid1,
                    teamid2: kc.teamid2,
                    map_name: kc.map_name,
                    name: kc.title,
                    desc: kc.desc,
                };
                _UpdateWithCurrentData(State(cp).aFlatKeyChainData, mapKeyChains.get(kc.kc_highlight), oData, _GetKeyChainData);
            });
        });
    }
    function MapDataById(savedFlatData) {
        const oldStickersData = new Map();
        if (savedFlatData && savedFlatData.length > 0) {
            for (let i = 0; i < savedFlatData.length; i++) {
                oldStickersData.set(('rawId' in savedFlatData[i]) ? savedFlatData[i].rawId : savedFlatData[i].kc_highlight, savedFlatData[i]);
            }
        }
        return oldStickersData;
    }
    function _UpdateWithCurrentData(aFlatStoredData, savedItemData, oData, _funcGetData) {
        if (!savedItemData) {
            savedItemData = _funcGetData(oData);
            aFlatStoredData.push(savedItemData);
        }
        _ApplyPriceData(savedItemData);
    }
    function _ApplyPriceData(item) {
        Object.assign(item, MajorStorePrices.GetItemPrice(item.itemId));
    }
    function _GetStickerData(oData) {
        const itemId = InventoryAPI.GetFauxItemIDFromDefAndPaintIndex(defidxStickerItem, oData.rawId);
        const numRarity = InventoryAPI.GetItemRarity(itemId);
        return {
            isPlayer: oData.isPlayer,
            isOrg: ('isOrg' in oData) ? oData.isOrg : false,
            rawId: oData.rawId,
            teamName: $.Localize('#CSGO_TeamID_' + oData.teamId),
            teamId: oData.teamId,
            teamTag: oData.team,
            playerCode: ('playerCode' in oData) ? oData.playerCode : '',
            playerNick: ('playerNick' in oData) ? oData.playerNick : '',
            realName: oData.isPlayer ? $.Localize('#SFUI_ProPlayer_' + oData.playerCode) : '',
            itemId: itemId,
            rarity: numRarity,
            rarityLookup: $.Localize('#major_store_filter_type_' + numRarity),
            name: InventoryAPI.GetItemName(itemId),
            displayName: ItemInfo.GetFormattedName(itemId),
            champion: oData.isChampion,
        };
    }
    function _GetKeyChainData(oData) {
        const itemId = InventoryAPI.GetFauxItemIDFromDefAndPaintIndex(defidxKeyChainItem, oData.kc_highlight);
        return {
            group_id: oData.group_id,
            itemid_dynamic_shop: oData.itemid_dynamic_shop,
            kc_highlight: oData.kc_highlight,
            displayName: ItemInfo.GetFormattedName(itemId),
            stage: oData.stage,
            teamid1: oData.teamid1,
            teamid2: oData.teamid2,
            map_name: oData.map_name,
            desc: $.Localize(oData.desc),
            itemId: itemId,
            name: $.Localize(oData.name),
        };
    }
    function UnreadyForDisplay() {
    }
    function _VariousButtonActionsAndEvents(cp) {
        const elSortDropDown = _SortDropDown(cp);
        elSortDropDown.SetSelected(SORT_DEFAULT);
        elSortDropDown.SetPanelEvent('oninputsubmit', () => _UpdateItemsList(cp, false));
        cp.FindChildInLayoutFile('id-search-filter-all').checked = true;
        cp.FindChildInLayoutFile('id-major-store-filter-pills').Children().forEach(btn => btn.SetPanelEvent('onactivate', () => _UpdateItemsList(cp, false)));
        cp.FindChildInLayoutFile('id-popup-major-store-back-btn').SetPanelEvent('onactivate', () => _GoBack(cp));
        cp.FindChildInLayoutFile('id-major-store-balance').SetPanelEvent('onmouseover', () => {
            cp.FindChildInLayoutFile('id-major-store-balance').SetDialogVariable('local-price', StoreAPI.GetStoreItemTokensBundlePrice('' + g_ActiveTournamentInfo.itemid_charge, 100, ''));
            const tooltip = $.Localize('#major_store_balance_tooltip' + (g_ActiveTournamentInfo.pp_fixed_prices ? '_fx' : ''), cp.FindChildInLayoutFile('id-major-store-balance'));
            UiToolkitAPI.ShowTitleTextTooltip('id-major-store-balance', '#CSGO_TournamentPass_' + g_ActiveTournamentInfo.location + '_credits', tooltip);
        });
        cp.FindChildInLayoutFile('id-major-store-balance').SetPanelEvent('onmouseout', () => {
            UiToolkitAPI.HideTitleTextTooltip();
        });
        cp.FindChildInLayoutFile('id-major-store-receipt').SetPanelEvent('onmouseover', () => {
            UiToolkitAPI.ShowTextTooltip('id-major-store-receipt', '#major_store_balance_receipt' + (g_ActiveTournamentInfo.pp_fixed_prices ? '_fx' : ''));
        });
        cp.FindChildInLayoutFile('id-major-store-receipt').SetPanelEvent('onmouseout', () => {
            UiToolkitAPI.HideTextTooltip();
        });
        cp.FindChildInLayoutFile('id-major-store-receipt').SetPanelEvent('onactivate', () => {
            SteamOverlayAPI.OpenUrlInOverlayOrExternalBrowser("https://" + SteamOverlayAPI.GetSteamCommunityURL() + "/my/gcpd/" + SteamOverlayAPI.GetAppID() + "/?tab=creditsaudit");
        });
        function _Callback() {
            _UpdateBalance(cp);
        }
        ;
        const callback = _TrackJSCallback(cp, UiToolkitAPI.RegisterJSCallback(_Callback));
        cp.FindChildInLayoutFile('id-major-store-cart-btn').SetPanelEvent('onactivate', () => {
            $.DispatchEvent("CSGOPlaySoundEffect", "UIPanorama.loadout_sector_select", "MOUSE");
            const popupPanel = UiToolkitAPI.ShowCustomLayoutPopupParameters('id-popup-shopping-cart-checkout', 'file://{resources}/layout/popups/popup_shopping_cart_checkout.xml', '&callback=' + callback);
            popupPanel.Data().eventId = g_ActiveTournamentInfo.eventid;
        });
        cp.FindChildInLayoutFile('id-major-store-cart-btn').SetPanelEvent('onmouseover', () => {
            UiToolkitAPI.ShowTextTooltip('id-major-store-cart-btn', '#major_store_checkout_empty_desc');
        });
        cp.FindChildInLayoutFile('id-major-store-cart-btn').SetPanelEvent('onmouseout', () => {
            UiToolkitAPI.HideTextTooltip();
        });
        const elSearchBox = cp.FindChildInLayoutFile('id-major-store-search-box');
        elSearchBox.SetPanelEvent('ontextentrychange', () => {
            _Debounce(cp, SEARCH_DEBOUNCE_HANDLE, .3, () => _OnSearchTextChanged(cp));
        });
        elSearchBox.SetPanelEvent('ontextentrysubmit', () => _OnSearchTextChanged(cp));
        cp.FindChildInLayoutFile('id-major-store-list-page').SetAcceptsFocus(true);
        cp.FindChildInLayoutFile('id-major-store-container').SetPanelEvent('onactivate', () => _CloseSortDropDown(cp));
        AddMajorTokensAnim.SetTransitionEndEvent(cp.FindChildInLayoutFile('id-major-store-add-tokens'));
    }
    function _CloseSortDropDown(cp) {
        const elMenu = _SortDropDown(cp).AccessDropDownMenu();
        if (!elMenu || !elMenu.visible) {
            return;
        }
        cp.FindChildInLayoutFile('id-major-store-list-page').SetFocus();
    }
    function _SortDropDown(cp) {
        return cp.FindChildInLayoutFile('id-major-store-sort-dropdown');
    }
    function _SetUpTitleBar(cp, eventId) {
        cp.SetDialogVariable('tournament_name', $.Localize('#CSGO_Tournament_Event_NameShort_' + eventId));
        cp.FindChildInLayoutFile('id-major-store-major-logo').SetImage('file://{images}/tournaments/backgrounds/pickem_mainmenu_promo_' + eventId + '.psd');
    }
    function _SetUpTeamsHome(cp) {
        _UpdateSaleBanner(cp);
        _SetUpFeaturedCarousel(cp);
    }
    function _UpdateSaleBanner(cp) {
        const maxDiscount = Math.max(0, ...State(cp).aFlatStickersData.map(s => s.discountPct ?? 0));
        const elBanner = cp.FindChildInLayoutFile('id-major-store-sale-banner');
        elBanner.SetDialogVariableInt('discount', maxDiscount);
        elBanner.visible = maxDiscount > 0;
    }
    function _SetUpTeamsBanner(cp) {
        const teams = g_ActiveTournamentTeams;
        const elParent = cp.FindChildInLayoutFile('id-major-store-banner-teams');
        const R2_X = 0.7548777;
        const R2_Y = 0.5698403;
        const startX = Math.random();
        const startY = Math.random();
        teams.forEach((team, i) => {
            const elPanel = $.CreatePanel('Button', elParent, '');
            elPanel.BLoadLayoutSnippet('banner-team-box');
            const szLogo = 'file://{images}/tournaments/teams/' + team.team + '.svg';
            elPanel.FindChildInLayoutFile('id-team-icon').SetImage(szLogo);
            elPanel.FindChildInLayoutFile('id-team-icon-blur').style.backgroundImage = 'url( "' + szLogo + '" )';
            elPanel.SetDialogVariable('name', $.Localize('#CSGO_TeamID_' + team.teamid));
            const x = Math.floor(((startX + i * R2_X) % 1) * 100);
            const y = Math.floor(((startY + i * R2_Y) % 1) * 100);
            elPanel.style.backgroundImage = _TileBgImage();
            elPanel.style.backgroundPosition = x + '% ' + y + '%';
            elPanel.SetPanelEvent('onactivate', () => {
                _ShowTeam(cp, team);
                $.DispatchEvent('CSGOPlaySoundEffect', 'UIPanorama.submenu_leveloptions_select', 'MOUSE');
            });
        });
    }
    function _PickFeatured() {
        const aTeamPicks = g_ActiveTournamentTeams.slice(0, FEATURED_TEAM_COUNT).flatMap(team => [
            { teamId: team.teamid, playerCode: '', champion: false },
            ...team.players.map(player => ({ teamId: team.teamid, playerCode: player.code, champion: false })),
        ]);
        const aChampionPicks = MajorStorePrices.HasChampionStickers()
            ? g_ActiveTournamentTeams.flatMap(team => team.champions.map(player => ({ teamId: team.teamid, playerCode: player.code, champion: true })))
            : [];
        const aChampions = MajorStorePrices.Shuffle(aChampionPicks).slice(0, FEATURED_CHAMPION_COUNT);
        const aTeams = MajorStorePrices.Shuffle(aTeamPicks).slice(0, FEATURED_PAGE_COUNT - aChampions.length);
        return MajorStorePrices.Shuffle([...aChampions, ...aTeams]);
    }
    function _GetFeaturedStickers(cp, pick) {
        return State(cp).aFlatStickersData
            .filter(s => s.teamId === pick.teamId && s.champion === pick.champion &&
            (pick.playerCode ? s.playerCode === pick.playerCode : !s.isPlayer))
            .sort((a, b) => b.rarity - a.rarity);
    }
    function _SetUpFeaturedCarousel(cp) {
        const elCarousel = cp.FindChildInLayoutFile('id-major-store-featured-carousel');
        State(cp).aFeaturedPicks.forEach((pick, nPage) => {
            const elPage = _GetOrCreatePanel(elCarousel, 'id-featured-page-' + nPage, 'popup-major-store__featured__page');
            elPage.hittest = false;
            const aStickers = _GetFeaturedStickers(cp, pick);
            for (let i = 0; i < aStickers.length; i++) {
                const elTile = _GetOrCreateTile(elPage, 'id-featured-tile-' + nPage + '-' + i, SNIPPET_STICKER_TILE, tile => tile.AddClass('featured'));
                _UpdateTile(cp, elTile, aStickers, i);
            }
        });
        _UpdateFeaturedHitTest(cp);
    }
    function _UpdateFeaturedHitTest(cp) {
        const elCarousel = cp.FindChildInLayoutFile('id-major-store-featured-carousel');
        const elFocus = elCarousel.GetFocusChild() ?? elCarousel.GetChild(0);
        for (const elPage of elCarousel.Children()) {
            elPage.hittestchildren = elPage === elFocus;
        }
    }
    function _GetOrCreatePanel(elParent, id, cls) {
        return elParent.FindChildInLayoutFile(id)
            ?? $.CreatePanel('Panel', elParent, id, { class: cls });
    }
    function _GetOrCreateTile(elParent, id, snippet, onCreate) {
        let elTile = elParent.FindChildInLayoutFile(id);
        if (!elTile) {
            elTile = $.CreatePanel('Panel', elParent, id);
            _LoadItemTileSnippet(elTile, snippet);
            onCreate?.(elTile);
        }
        return elTile;
    }
    function _TileBgImage() {
        return 'url( "file://{images}/tournaments/backgrounds/store_team_tile_bg_' + g_ActiveTournamentInfo.eventid + '.psd" )';
    }
    function _LoadItemTileSnippet(elTile, szSnippet) {
        elTile.BLoadLayoutSnippet(szSnippet);
        const elImage = elTile.FindChildInLayoutFile('id-store-item-image_container');
        elImage.style.backgroundImage = _TileBgImage();
        elImage.style.backgroundSize = 'auto';
    }
    function _StickersTitle(cp, szName) {
        cp.SetDialogVariable('team-name', szName);
        return $.Localize('#major_store_team_stickers', cp);
    }
    function _ShowTeam(cp, team) {
        State(cp).activeTeam = team;
        cp.FindChildInLayoutFile(VIEW_TEAM).SetDialogVariable('team-title', _StickersTitle(cp, $.Localize('#CSGO_TeamID_' + team.teamid)));
        _SetActiveNavTab(cp, NAV_TAB_NONE);
        _ShowMainPanel(cp, VIEW_TEAM);
    }
    function _InTeamGridColumn(sticker, szPlayerCode) {
        return szPlayerCode ? sticker.playerCode === szPlayerCode : !sticker.isPlayer;
    }
    function _TeamGridLayout(team, aStickers) {
        const aColumns = [
            { code: '', label: $.Localize('#CSGO_TeamID_' + team.teamid) },
            ...team.players.map(player => ({ code: player.code, label: player.nick })),
        ];
        const aRows = TEAM_GRID_RARITIES.map(nRarity => ({
            icon: 'file://{images}/icons/ui/sticker_rarity_' + nRarity + '.svg',
            label: $.Localize('#major_store_filter_type_' + nRarity),
            aStickers: aColumns.map(col => aStickers.find(s => s.rarity === nRarity && _InTeamGridColumn(s, col.code))),
        }));
        return { aColumns, aRows };
    }
    function _BuildTeamGrid(cp) {
        const elGrid = cp.FindChildInLayoutFile('id-major-store-team-grid');
        elGrid.RemoveAndDeleteChildren();
        m_aTeamGridCells = [];
        m_aTeamGridLines = [];
        const team = State(cp).activeTeam;
        if (!team) {
            return;
        }
        const { aColumns, aRows } = _TeamGridLayout(team, State(cp).aFlatStickersData.filter(s => !s.isOrg && !s.champion && s.teamId === team.teamid));
        const elTitleRow = _AddGridRow(elGrid);
        _AddGridSpacer(elTitleRow, 'icon');
        aColumns.forEach(col => _AddGridTitle(elTitleRow, col.label));
        _AddGridSpacer(elTitleRow, 'tab');
        const aColumnCells = aColumns.map(() => []);
        for (const row of aRows) {
            const elRow = _AddGridRow(elGrid);
            _AddGridRowIcon(elRow, row.icon, row.label);
            const aRowCells = [];
            row.aStickers.forEach((sticker, nCol) => {
                if (!sticker) {
                    $.CreatePanel('Panel', elRow, '', { class: 'popup-major-store__team-grid__empty' });
                    return;
                }
                const cell = { elTile: _AddGridTile(cp, elRow, sticker), sticker };
                m_aTeamGridCells.push(cell);
                aRowCells.push(cell);
                aColumnCells[nCol].push(cell);
            });
            _AddGridTab(elRow, 'row', aRowCells);
        }
        const elFooter = _AddGridRow(elGrid);
        _AddGridSpacer(elFooter, 'icon');
        aColumnCells.forEach(aCells => _AddGridTab(elFooter, 'column', aCells));
        _AddGridSpacer(elFooter, 'tab');
    }
    function _AddGridRow(elGrid) {
        return $.CreatePanel('Panel', elGrid, '', { class: 'popup-major-store__team-grid__row' });
    }
    function _AddGridSpacer(elRow, szType) {
        $.CreatePanel('Panel', elRow, '', { class: 'popup-major-store__grid-spacer ' + szType });
    }
    function _AddGridTitle(elRow, szText) {
        const elLabel = $.CreatePanel('Label', elRow, '', { class: 'stratum-medium popup-major-store__grid-title' });
        elLabel.text = szText;
    }
    function _AddGridRowIcon(elRow, szIcon, szLabel) {
        const elCell = $.CreatePanel('Panel', elRow, '', { class: 'popup-major-store__grid-row-icon' });
        const elIcon = $.CreatePanel('Image', elCell, '', { src: szIcon, textureheight: '32', texturewidth: '-1' });
        elIcon.SetPanelEvent('onmouseover', () => UiToolkitAPI.ShowTextTooltipOnPanel(elIcon, szLabel));
        elIcon.SetPanelEvent('onmouseout', () => UiToolkitAPI.HideTextTooltip());
    }
    function _AddGridTile(cp, elRow, sticker) {
        const elTile = $.CreatePanel('Panel', elRow, '');
        _LoadItemTileSnippet(elTile, SNIPPET_STICKER_TILE);
        elTile.AddClass('grid');
        _UpdateTile(cp, elTile, [sticker], 0);
        return elTile;
    }
    function _AddGridTab(elRow, szType, aCells) {
        const elCell = $.CreatePanel('Panel', elRow, '', { class: 'popup-major-store__grid-tab-cell ' + szType });
        const elBtn = $.CreatePanel('Button', elCell, 'id-major-store-grid-tab-' + m_aTeamGridLines.length, { class: 'popup-major-store__grid-tab' });
        $.CreatePanel('Image', elBtn, '', { src: 'file://{images}/icons/ui/add_to_cart.svg', textureheight: '28', texturewidth: '-1', hittest: 'false' });
        const line = { elBtn, aCells };
        m_aTeamGridLines.push(line);
        elBtn.SetPanelEvent('onactivate', () => _AddGridLineToCart(line));
        elBtn.SetPanelEvent('onmouseover', () => {
            aCells.forEach(cell => cell.elTile.AddClass('line-hover'));
            _ShowGridTabTooltip(line);
        });
        elBtn.SetPanelEvent('onmouseout', () => {
            aCells.forEach(cell => cell.elTile.RemoveClass('line-hover'));
            UiToolkitAPI.HideTitleTextTooltip();
        });
        _UpdateGridLine(line);
    }
    function _GridLineTotal(line) {
        return line.aCells.reduce((nSum, cell) => nSum + _EffectivePrice(cell.sticker), 0);
    }
    function _ShowGridTabTooltip(line) {
        const nTotal = _GridLineTotal(line);
        const szRealPrice = nTotal > 0 ? StoreAPI.GetStoreItemTokensBundlePrice('' + g_ActiveTournamentInfo.itemid_charge, nTotal, '') : '';
        let szText = $.Localize('#major_store_grid_tab_tooltip', line.elBtn);
        const nInCart = line.aCells.filter(cell => ShoppingCart.cart.getItemQuantity(cell.sticker.itemId) > 0).length;
        if (nInCart > 0) {
            line.elBtn.SetDialogVariableInt('in-cart', nInCart);
            szText += '<br>' + $.Localize('#major_store_grid_tab_in_cart', line.elBtn);
        }
        UiToolkitAPI.ShowTitleTextTooltipStyled(line.elBtn.id, szRealPrice, szText, 'major-store-grid-tab-tooltip');
    }
    function _UpdateGridLine(line) {
        line.elBtn.SetDialogVariableInt('count', line.aCells.length);
        line.elBtn.SetDialogVariableInt('price', _GridLineTotal(line));
        line.elBtn.SetHasClass('empty', line.aCells.length === 0);
        line.elBtn.enabled = line.aCells.length > 0;
    }
    function _AddGridLineToCart(line) {
        if (line.aCells.length === 0) {
            return;
        }
        const nAdded = ShoppingCart.cart.addItems(line.aCells.map(cell => _CartProduct(cell.sticker)));
        $.DispatchEvent('CSGOPlaySoundEffect', nAdded === line.aCells.length ? 'UIPanorama.generic_button_press' : 'UIPanorama.buymenu_failure', 'MOUSE');
        if (nAdded > 0) {
            _ShowGridTabTooltip(line);
            line.aCells.forEach(cell => cell.elTile.AddClass('line-added'));
            $.Schedule(0.6, () => line.aCells.forEach(cell => {
                if (cell.elTile.IsValid()) {
                    cell.elTile.RemoveClass('line-added');
                }
            }));
        }
    }
    function _RefreshTeamGrid(cp) {
        m_aTeamGridCells.forEach(cell => _UpdateTile(cp, cell.elTile, [cell.sticker], 0));
        m_aTeamGridLines.forEach(_UpdateGridLine);
    }
    function _OrgName() {
        return $.Localize('#CSGO_' + g_ActiveTournamentInfo.organization);
    }
    function _EventListSource(cp) {
        return {
            title: _StickersTitle(cp, _OrgName()),
            navTabKey: 'event',
            isSearch: false,
            getItems: (cp) => State(cp).aFlatStickersData
                .filter(s => s.isOrg)
                .sort((a, b) => b.rarity - a.rarity),
        };
    }
    function _ChampionsListSource(cp) {
        return {
            title: _StickersTitle(cp, $.Localize('#major_store_nav_tab_champions')),
            navTabKey: 'champions',
            isSearch: false,
            layoutClass: 'champions',
            getItems: (cp) => State(cp).aFlatStickersData
                .filter(s => s.champion)
                .sort((a, b) => b.rarity - a.rarity),
        };
    }
    function _SearchListSource(szReturnTab) {
        return {
            title: $.Localize('#major_store_search_results'),
            navTabKey: NAV_TAB_NONE,
            isSearch: true,
            getItems: (cp) => _GetSearchListItems(cp),
            back: (cp) => _ShowTab(cp, szReturnTab),
        };
    }
    function _ShowList(cp, source) {
        State(cp).listSource = source;
        const elList = cp.FindChildInLayoutFile(VIEW_LIST);
        elList.SetDialogVariable('list-title', source.title);
        elList.SwitchClass('list-layout', source.layoutClass ?? '');
        cp.FindChildInLayoutFile('id-major-store-filter-row').visible = source.isSearch;
        _SetActiveNavTab(cp, source.navTabKey);
        _ShowMainPanel(cp, VIEW_LIST);
    }
    function _UpdateItemsList(cp, bDisableScroll) {
        const source = State(cp).listSource;
        if (!source)
            return;
        const elLister = cp.FindChildInLayoutFile('id-major-store-items-lister');
        const aItems = source.getItems(cp);
        if (source.isSearch) {
            const elList = cp.FindChildInLayoutFile(VIEW_LIST);
            elList.SetDialogVariableInt('result-count', aItems.length);
            elList.SetDialogVariable('list-title', $.Localize('#major_store_search_results_count', elList));
        }
        elLister.SetLoadListItemFunction((elLister, nPanelIdx, reusePanel) => {
            const bIsSticker = 'rawId' in aItems[nPanelIdx];
            if (!reusePanel || !reusePanel.IsValid()) {
                reusePanel = $.CreatePanel('Panel', elLister, '');
            }
            _LoadTileSnippet(reusePanel, bIsSticker ? SNIPPET_STICKER_TILE : SNIPPET_KEYCHAIN_TILE);
            if (bIsSticker) {
                _UpdateTile(cp, reusePanel, aItems, nPanelIdx);
            }
            else {
                _UpdateKeyChainsTile(cp, reusePanel, aItems, nPanelIdx);
            }
            return reusePanel;
        });
        elLister.UpdateListItems(aItems.length);
        if (!bDisableScroll)
            elLister.ScrollToTop();
    }
    function _LoadTileSnippet(elTile, szSnippet) {
        if (elTile.GetAttributeString('data-snippet', '') === szSnippet) {
            return;
        }
        elTile.RemoveAndDeleteChildren();
        elTile.RemoveClass('major-store__sticker-tile');
        elTile.RemoveClass('major-store__keychain-tile');
        _LoadItemTileSnippet(elTile, szSnippet);
        elTile.SetAttributeString('data-snippet', szSnippet);
    }
    function _SortItems(aItems, szSortId) {
        const compare = SORT_OPTIONS[szSortId] ?? SORT_OPTIONS[SORT_DEFAULT];
        return [...aItems].sort((a, b) => compare(a, b) || (_EffectivePrice(b) - _EffectivePrice(a)) || _CompareById(a, b));
    }
    function _UpdateBalance(cp) {
        const idxLookup = InventoryAPI.GetCacheTypeElementIndexByKey('SeasonalOperations', g_ActiveTournamentInfo.credits_id);
        let nRedeemableBalance = 0;
        if (g_ActiveTournamentInfo.credits_id == InventoryAPI.GetCacheTypeElementFieldByIndex('SeasonalOperations', idxLookup, 'season_value')) {
            nRedeemableBalance = InventoryAPI.GetCacheTypeElementFieldByIndex('SeasonalOperations', idxLookup, 'redeemable_balance');
            nRedeemableBalance = (nRedeemableBalance === null || nRedeemableBalance === undefined) ? 0 : nRedeemableBalance;
        }
        if (State(cp).activatedCredits > 0) {
            const elNotification = cp.FindChildInLayoutFile('id-major-store-add-tokens');
            _PushOverlay(cp, 'id-major-store-add-tokens');
            const tempBalance = nRedeemableBalance - State(cp).activatedCredits;
            cp.SetDialogVariableInt('balance', tempBalance);
            function CallAtEndAnimation() {
                _PopOverlay();
                cp.FindChildInLayoutFile('id-major-store-balance').TriggerClass('popup-major-store__top-bar__balance-anim');
                cp.SetDialogVariableInt('balance', nRedeemableBalance);
            }
            AddMajorTokensAnim.StartAnim(elNotification, cp.FindChildInLayoutFile('id-major-store-balance'), State(cp).activatedCredits, CallAtEndAnimation);
            State(cp).activatedCredits = 0;
        }
        else {
            cp.SetDialogVariableInt('balance', nRedeemableBalance);
        }
    }
    function _ClearTextSearch(cp) {
        const elSearchBox = cp.FindChildInLayoutFile('id-major-store-search-box');
        elSearchBox.ClearSelection();
        elSearchBox.text = '';
    }
    function _SetUpKeyChainsPage(cp) {
        const elParent = cp.FindChildInLayoutFile(VIEW_CHARMS);
        const numStages = g_ActiveTournamentHighlights.length;
        for (let i = numStages - 1; i >= 0; --i) {
            const stage = g_ActiveTournamentHighlights[i];
            let elPanel = elParent.FindChildInLayoutFile('id-keychains-stage-' + stage.group_id);
            if (!elPanel) {
                elPanel = $.CreatePanel('Panel', elParent, 'id-keychains-stage-' + stage.group_id);
                elPanel.BLoadLayoutSnippet('keychain-section');
                elPanel.SetDialogVariable('stage-title', $.Localize('#CSGO_Tournament_Event_Stage_' + stage.stage));
            }
            const keyChains = State(cp).aFlatKeyChainData.filter((keychain) => keychain.stage === stage.stage);
            const elContainer = elPanel.FindChildInLayoutFile('id-keychains-container');
            keyChains.forEach((keychain, idx) => {
                let elTile = elParent.FindChildInLayoutFile('id-keychain-' + keychain.kc_highlight);
                if (!elTile) {
                    elTile = $.CreatePanel('Panel', elContainer, 'id-keychain-' + keychain.kc_highlight);
                    _LoadItemTileSnippet(elTile, SNIPPET_KEYCHAIN_TILE);
                }
                _UpdateKeyChainsTile(cp, elTile, keyChains, idx);
            });
        }
    }
    function _UpdateTile(cp, reusePanel, filteredList, nPanelIdx) {
        const stickerData = filteredList[nPanelIdx];
        reusePanel.SetDialogVariable('title', stickerData.isPlayer ?
            stickerData.playerNick :
            stickerData.isOrg ?
                _OrgName() :
                stickerData.teamName);
        MajorStorePrices.SetPriceOnPanel(reusePanel, stickerData);
        _ShoppingCartControlsOnTile(stickerData, reusePanel);
        reusePanel.SwitchClass('rarity', 'rarity-' + stickerData.rarity);
        reusePanel.SwitchClass('sticker-type', stickerData.champion ? 'champion' : '');
        reusePanel.FindChildInLayoutFile('id-store-item-rarity-bar').style.washColor = InventoryAPI.GetItemRarityColor(stickerData.itemId);
        reusePanel.SetHasClass('is-player', stickerData.isPlayer);
        reusePanel.FindChildInLayoutFile('id-store-item-image').itemid = stickerData.itemId;
        reusePanel.FindChildInLayoutFile('id-store-item-team-logo').SetImage(stickerData.isOrg ?
            'file://{images}/tournaments/events/tournament_logo_' + g_ActiveTournamentInfo.eventid + '.svg' :
            'file://{images}/tournaments/teams/' + stickerData.teamTag + '.svg');
        reusePanel.SetPanelEvent('onmouseover', () => {
            _MakeModelPanel(reusePanel, stickerData.itemId);
            MajorStorePrices.ShowRealPrice(reusePanel, stickerData);
        });
        reusePanel.SetPanelEvent('onmouseout', () => {
            MajorStorePrices.HideRealPrice(reusePanel);
            _DeleteModelPanel(reusePanel);
        });
        _RebindOpenModelPanel(reusePanel, stickerData.itemId);
        reusePanel.FindChildInLayoutFile('id-inspect-sticker').SetPanelEvent('onactivate', () => {
            _OpenFullscreenInspect(stickerData);
        });
    }
    function _RebindOpenModelPanel(reusePanel, itemId) {
        const MapPanel = reusePanel.FindChildInLayoutFile('id-store-item-model');
        if (MapPanel && MapPanel.IsValid())
            MapPanel.SetItemItemId(itemId, '');
    }
    function _MakeModelPanel(reusePanel, itemId) {
        let elParent = reusePanel.FindChildInLayoutFile('id-store-item-image_container');
        let MapPanel = elParent.FindChildInLayoutFile('id-store-item-model');
        if (!MapPanel) {
            MapPanel = $.CreatePanel('MapItemPreviewPanel', elParent, 'id-store-item-model', {
                class: 'major-store__item-tile__model',
                "require-composition-layer": "true",
                'transparent-background': true,
                'disable-depth-of-field': true,
                player: "false",
                map: "ui/xpshop_item",
                initial_entity: 'item',
                active_item_idx: 0,
                camera: 'camera_weapon_7',
                mouse_rotate: "false",
                auto_recenter: true,
                tabindex: "auto",
                selectionpos: "auto",
                hittest: "true",
                hide_while_waiting_for_composite_materials: "false"
            });
            MapPanel.SetRotationLimits(60, 45);
            MapPanel.SetAutoRotateAmount(20, -2);
            MapPanel.SetAutoRotatePeriod(6, 6);
            let nRenderInterval = 1;
            MapPanel.SetRenderInterval(nRenderInterval);
        }
        MapPanel.SetItemItemId(itemId, '');
    }
    function _DeleteModelPanel(reusePanel) {
        let MapPanel = reusePanel.FindChildInLayoutFile('id-store-item-model');
        if (MapPanel !== null && MapPanel.IsValid()) {
            MapPanel.DeleteAsync(0);
        }
    }
    function _UpdateKeyChainsTile(cp, reusePanel, filteredList, nPanelIdx) {
        const keychainData = filteredList[nPanelIdx];
        reusePanel.SetDialogVariable('title', keychainData.name);
        MajorStorePrices.SetPriceOnPanel(reusePanel, keychainData);
        _ShoppingCartControlsOnTile(keychainData, reusePanel);
        reusePanel.SetHasClass('is-final', keychainData.stage === 97);
        reusePanel.SetDialogVariable('stage', $.Localize('#CSGO_Tournament_Event_Stage_' + keychainData.stage));
        reusePanel.FindChildInLayoutFile('id-store-item-image').itemid = keychainData.itemId;
        reusePanel.FindChildInLayoutFile('id-store-item-team-1').SetImage('file://{images}/tournaments/teams/' + PredictionsAPI.GetTeamTag(keychainData.teamid1) + '.svg');
        reusePanel.FindChildInLayoutFile('id-store-item-team-2').SetImage('file://{images}/tournaments/teams/' + PredictionsAPI.GetTeamTag(keychainData.teamid2) + '.svg');
        reusePanel.SetPanelEvent('onmouseover', () => {
            if (jsTooltipDelayHandle) {
                $.CancelScheduled(jsTooltipDelayHandle);
                jsTooltipDelayHandle = null;
            }
            jsTooltipDelayHandle = $.Schedule(.4, () => {
                {
                    _ShowVideoClip(reusePanel, keychainData.itemId);
                }
            });
            MajorStorePrices.ShowRealPrice(reusePanel, keychainData);
        });
        reusePanel.SetPanelEvent('onmouseout', () => {
            if (jsTooltipDelayHandle) {
                $.CancelScheduled(jsTooltipDelayHandle);
                jsTooltipDelayHandle = null;
            }
            MajorStorePrices.HideRealPrice(reusePanel);
            _HideVideoClip(reusePanel, keychainData.itemId);
        });
        if (reusePanel.FindChildTraverse('id-store-item-movie-container')?.BHasClass('play'))
            _ShowVideoClip(reusePanel, keychainData.itemId);
        reusePanel.FindChildInLayoutFile('id-inspect-sticker').SetPanelEvent('onactivate', () => {
            _OpenFullscreenInspect(keychainData);
        });
    }
    let jsTooltipDelayHandle = null;
    function _ShowVideoClip(elPanel, itemId) {
        const reelId = InventoryAPI.GetItemAttributeValue(itemId, '{uint32}keychain slot 0 highlight');
        if (reelId) {
            const reelJson = InventoryAPI.BuildHighlightReelSchemaJSON(reelId);
            const reelSchemaDef = JSON.parse(reelJson);
            const videoPlayerContainer = elPanel.FindChildTraverse('id-store-item-movie-container');
            const videoPlayer = elPanel.FindChildTraverse('id-store-item-movie');
            if (videoPlayerContainer && videoPlayer) {
                videoPlayerContainer.AddClass('play');
                videoPlayer.AddClass('play');
                videoPlayer.SetMovie(reelSchemaDef["url_480p"]);
                videoPlayer.Play();
            }
        }
    }
    function _HideVideoClip(elPanel, itemId) {
        if (InventoryAPI.GetItemAttributeValue(itemId, '{uint32}keychain slot 0 highlight')) {
            const videoPlayerContainer = elPanel.FindChildTraverse('id-store-item-movie-container');
            const videoPlayer = elPanel.FindChildTraverse('id-store-item-movie');
            if (videoPlayerContainer && videoPlayer) {
                videoPlayerContainer.RemoveClass('play');
                videoPlayer.RemoveClass('play');
                videoPlayer.Stop();
            }
        }
    }
    function _CartProduct(item) {
        return { id: item.itemId, name: item.displayName, price: _EffectivePrice(item) };
    }
    function _ShoppingCartControlsOnTile(stickerData, reusePanel) {
        const shopItem = _CartProduct(stickerData);
        ShoppingCart.cart.subscribeToUpdates(reusePanel, 'tile-counter', () => {
            const quantityInCart = ShoppingCart.cart.getItemQuantity(stickerData.itemId);
            reusePanel.SetHasClass('show-quantity', quantityInCart > 0);
            reusePanel.SetDialogVariableInt('quantity', quantityInCart);
        });
        reusePanel.FindChildInLayoutFile('id-store-item-add-to-cart-btn').SetPanelEvent('onactivate', () => {
            ShoppingCart.cart.addItem(shopItem);
            if (ShoppingCart.cart.getItemQuantity(stickerData.itemId) >= 10 || ShoppingCart.cart.getTotalItems() >= 100) {
                $.DispatchEvent('CSGOPlaySoundEffect', 'UIPanorama.buymenu_failure', 'MOUSE');
                return;
            }
            $.DispatchEvent('CSGOPlaySoundEffect', 'UIPanorama.generic_button_press', 'MOUSE');
        });
        reusePanel.FindChildInLayoutFile('id-store-item-remove-from-cart-btn').SetPanelEvent('onactivate', () => {
            ShoppingCart.cart.decrementItem(shopItem.id);
            $.DispatchEvent('CSGOPlaySoundEffect', 'UIPanorama.generic_button_press', 'MOUSE');
        });
    }
    function _OpenFullscreenInspect(itemData) {
        const elPanel = UiToolkitAPI.ShowCustomLayoutPopup('', 'file://{resources}/layout/popups/popup_inventory_inspect.xml');
        let oSettings = {
            item_id: itemData.itemId,
            inspect_only: true,
            hide_all_action_items: true,
            price_in_tokens: _EffectivePrice(itemData),
        };
        elPanel.Data().oSettings = oSettings;
    }
    function _Debounce(cp, handleName, delay, fnAction) {
        const data = cp.Data();
        if (data[handleName]) {
            $.CancelScheduled(data[handleName]);
            data[handleName] = null;
        }
        data[handleName] = $.Schedule(delay, fnAction);
    }
    function _ScoreStickerSearch(stickers, lowerTokens) {
        const szMajor = $.Localize('#major_store_nav_tab_major').toLowerCase();
        const szChampions = $.Localize('#major_store_nav_tab_champions').toLowerCase();
        return stickers.map(sticker => {
            let totalScore = 0;
            const nick = sticker.playerCode.toLowerCase();
            const tag = (sticker.teamTag) ? sticker.teamTag.toLowerCase() : '';
            const rarity = sticker.rarityLookup.toLowerCase();
            const team = (sticker.teamName) ? sticker.teamName.toLowerCase() : '';
            const real = (sticker.realName) ? sticker.realName.toLowerCase() : '';
            const name = (sticker.name) ? sticker.name.toLowerCase() : '';
            const category = sticker.champion ? szChampions : szMajor;
            const hasMatch = lowerTokens.every(token => {
                let tokenScore = 0;
                if (nick === token || nick.startsWith(token))
                    tokenScore = 100;
                else if (nick.includes(token))
                    tokenScore = 80;
                else if (tag.includes(token))
                    tokenScore = 60;
                else if (rarity.includes(token))
                    tokenScore = 40;
                else if (category.includes(token))
                    tokenScore = 35;
                else if (name.includes(token))
                    tokenScore = 30;
                else if (team.includes(token) || real.includes(token))
                    tokenScore = 20;
                totalScore += tokenScore;
                return tokenScore > 0;
            });
            return { sticker, score: totalScore, isValid: hasMatch };
        })
            .filter(result => result.isValid)
            .sort((a, b) => b.score - a.score)
            .map(result => result.sticker);
    }
    function _ScoreKeyChainSearch(keychains, lowerTokens) {
        return keychains.map(item => {
            let totalScore = 0;
            const name = item.name ? item.name.toLowerCase() : '';
            const mapName = item.map_name ? item.map_name.toLowerCase() : '';
            const stage = item.stage ? $.Localize('#CSGO_Tournament_Event_Stage_' + item.stage).toLowerCase() : '';
            const team1 = item.teamid1 ? $.Localize('#CSGO_TeamID_' + item.teamid1).toLowerCase() : '';
            const team2 = item.teamid2 ? $.Localize('#CSGO_TeamID_' + item.teamid2).toLowerCase() : '';
            const hasMatch = lowerTokens.every(token => {
                let tokenScore = 0;
                if (name === token || name.startsWith(token))
                    tokenScore = 100;
                else if (name.includes(token))
                    tokenScore = 80;
                else if (mapName.includes(token))
                    tokenScore = 60;
                else if (stage.includes(token))
                    tokenScore = 40;
                else if (team1.includes(token) || team2.includes(token))
                    tokenScore = 20;
                totalScore += tokenScore;
                return tokenScore > 0;
            });
            return { item, score: totalScore, isValid: hasMatch };
        })
            .filter(result => result.isValid)
            .sort((a, b) => b.score - a.score)
            .map(result => result.item);
    }
    function _GetItemsForSearch(cp, searchTxt) {
        const tokens = searchTxt.toLowerCase().trim().split(/\s+/).filter(t => t.length > 0);
        if (tokens.length === 0)
            return { stickerResults: [], keychainResults: [] };
        const szKey = tokens.join(' ');
        const cached = State(cp).searchCache;
        if (cached && cached.key === szKey)
            return cached.results;
        const results = {
            stickerResults: _ScoreStickerSearch(State(cp).aFlatStickersData, tokens),
            keychainResults: _ScoreKeyChainSearch(State(cp).aFlatKeyChainData, tokens),
        };
        State(cp).searchCache = { key: szKey, results };
        return results;
    }
    function _SearchText(cp) {
        return cp.FindChildInLayoutFile('id-major-store-search-box').text;
    }
    function _IsSearchActive(cp) {
        return _ActiveView()?.id === VIEW_LIST && !!State(cp).listSource?.isSearch;
    }
    function _OnSearchTextChanged(cp) {
        const bHasText = _SearchText(cp).trim().length > 0;
        if (_IsSearchActive(cp)) {
            if (bHasText)
                _UpdateItemsList(cp, false);
            else
                _GoBack(cp);
            return;
        }
        if (!bHasText)
            return;
        cp.FindChildInLayoutFile('id-search-filter-all').checked = true;
        _ShowList(cp, _SearchListSource(m_activeTabKey));
    }
    function _FilterSearchResults(results, szFilter) {
        if (szFilter === 'all') {
            return [...results.stickerResults, ...results.keychainResults];
        }
        else if (szFilter === 'charms') {
            return results.keychainResults;
        }
        else {
            return results.stickerResults.filter(s => s.rarity === Number(szFilter));
        }
    }
    function _GetSearchListItems(cp) {
        const results = _GetItemsForSearch(cp, _SearchText(cp));
        const elAll = cp.FindChildInLayoutFile('id-search-filter-all');
        for (const elPill of cp.FindChildInLayoutFile('id-major-store-filter-pills').Children()) {
            const szPillFilter = elPill.GetAttributeString('data-filter', 'all');
            elPill.visible = szPillFilter === 'all' || _FilterSearchResults(results, szPillFilter).length > 0;
        }
        let elSelected = elAll.GetSelectedButton();
        if (!elSelected || !elSelected.visible) {
            elAll.checked = true;
            elSelected = elAll;
        }
        const aItems = _FilterSearchResults(results, elSelected.GetAttributeString('data-filter', 'all'));
        const selected = _SortDropDown(cp).GetSelected();
        return _SortItems(aItems, selected ? selected.id : SORT_DEFAULT);
    }
    function _SetUpStoreNavTabs(cp) {
        STORE_NAV_TABS.forEach(tab => {
            const elTab = cp.FindChildInLayoutFile(tab.btnId);
            elTab.visible = tab.isAvailable(cp);
            elTab.SetPanelEvent('onactivate', () => {
                if (m_bSyncingNavTabs)
                    return;
                _ShowTab(cp, tab.key);
            });
        });
    }
    function _ShowTab(cp, key) {
        const tab = STORE_NAV_TABS.find(t => t.key === key) ?? STORE_NAV_TABS[0];
        _ClearTextSearch(cp);
        _SetActiveNavTab(cp, tab.key);
        tab.show(cp);
    }
    function _SetActiveNavTab(cp, key) {
        m_bSyncingNavTabs = true;
        STORE_NAV_TABS.forEach(tab => {
            cp.FindChildInLayoutFile(tab.btnId).checked = (tab.key === key);
        });
        m_bSyncingNavTabs = false;
        if (key !== NAV_TAB_NONE) {
            m_activeTabKey = key;
        }
    }
    function _FindView(viewId) {
        return STORE_VIEWS.find(view => view.id === viewId);
    }
    function _ActiveView() {
        return (m_activeMain && m_activeMain.IsValid()) ? _FindView(m_activeMain.id) : undefined;
    }
    function _ShowMainPanel(cp, viewId) {
        _CloseSortDropDown(cp);
        const view = _FindView(viewId);
        const elNext = cp.FindChildInLayoutFile(viewId);
        if (!view || !elNext) {
            return;
        }
        if (elNext === m_activeMain) {
            if (view.rebuildIfActive) {
                view.onShow(cp);
                elNext.TriggerClass('panel-reveal');
            }
            _UpdateFooterButtons(cp);
            return;
        }
        view.onShow(cp);
        if (m_activeMain && m_activeMain.IsValid()) {
            m_activeMain.AddClass('hidden');
        }
        elNext.RemoveClass('hidden');
        elNext.TriggerClass('panel-reveal');
        m_activeMain = elNext;
        _UpdateFooterButtons(cp);
        $.DispatchEvent('CSGOPlaySoundEffect', 'inventory_inspect_close', 'MOUSE');
    }
    function _BackAction(cp) {
        const viewId = _ActiveView()?.id;
        if (viewId === VIEW_TEAM) {
            return (cp) => _ShowTab(cp, 'team');
        }
        if (viewId === VIEW_LIST) {
            return State(cp).listSource?.back;
        }
        return undefined;
    }
    function _GoBack(cp) {
        _BackAction(cp)?.(cp);
    }
    function _UpdateFooterButtons(cp) {
        const bCanGoBack = !!_BackAction(cp);
        cp.FindChildInLayoutFile('id-popup-major-store-close-btn').visible = !bCanGoBack;
        cp.FindChildInLayoutFile('id-popup-major-store-back-btn').visible = bCanGoBack;
    }
    function _PushOverlay(cp, panelId) {
        const overlay = $.GetContextPanel().FindChildTraverse(panelId);
        if (!overlay || m_overlayStack.includes(overlay))
            return;
        m_overlayStack.push(overlay);
        overlay.RemoveClass('hidden');
    }
    function _PopOverlay() {
        const topOverlay = m_overlayStack.pop();
        if (topOverlay && topOverlay.IsValid()) {
            topOverlay.AddClass('hidden');
            return true;
        }
        return false;
    }
    function OnCancelPressed() {
        if (m_overlayStack.includes($.GetContextPanel().FindChildInLayoutFile('id-major-store-loading'))) {
            return true;
        }
        if (m_overlayStack.length > 0) {
            const topOverlay = m_overlayStack.pop();
            $.GetContextPanel().FindChildTraverse(topOverlay.id).AddClass('hidden');
            return true;
        }
        const cp = $.GetContextPanel();
        if (_BackAction(cp)) {
            _GoBack(cp);
            return true;
        }
        ClosePopup();
        return true;
    }
    PopupMajorStore.OnCancelPressed = OnCancelPressed;
    {
        const cp = $.GetContextPanel();
        $.RegisterEventHandler('ReadyForDisplay', cp, ReadyForDisplay);
        $.RegisterEventHandler('UnreadyForDisplay', cp, UnreadyForDisplay);
        $.RegisterForUnhandledEvent('PanoramaComponent_MyPersona_GcLogonNotificationReceived', ReadyForDisplay);
        $.RegisterForUnhandledEvent('PanoramaComponent_MyPersona_UpdateConnectionToGC', ReadyForDisplay);
        $.RegisterForUnhandledEvent('PanoramaComponent_Store_VolatileShopSubscribe', (...args) => { OnVolatileShopSubscribe(...args, cp); });
        $.RegisterEventHandler('SetCarouselSelectedChild', cp, () => _UpdateFeaturedHitTest(cp));
        cp.RegisterForReadyEvents(true);
        if (cp.BReadyForDisplay()) {
            ReadyForDisplay();
        }
    }
})(PopupMajorStore || (PopupMajorStore = {}));
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoicG9wdXBfbWFqb3Jfc3RvcmUuanMiLCJzb3VyY2VSb290IjoiIiwic291cmNlcyI6WyIuLi8uLi8uLi8uLi8uLi9jb250ZW50L2NzZ28vcGFub3JhbWEvc2NyaXB0cy9wb3B1cHMvcG9wdXBfbWFqb3Jfc3RvcmUudHMiXSwibmFtZXMiOltdLCJtYXBwaW5ncyI6IjtBQUFBLHFDQUFxQztBQUNyQyxpREFBaUQ7QUFDakQsK0NBQStDO0FBQy9DLGlEQUFpRDtBQUNqRCxtREFBbUQ7QUFDbkQsMkRBQTJEO0FBQzNELGdEQUFnRDtBQUNoRCw4RUFBOEU7QUFDOUUsNEVBQTRFO0FBQzVFLDREQUE0RDtBQUM1RCw2Q0FBNkM7QUFDN0Msd0RBQXdEO0FBRXhELElBQVUsZUFBZSxDQSs1RHhCO0FBLzVERCxXQUFVLGVBQWU7SUFFckIsTUFBTSxpQkFBaUIsR0FBRyxZQUFZLENBQUMsd0NBQXdDLENBQUUsU0FBUyxDQUFFLENBQUM7SUFDN0YsTUFBTSxrQkFBa0IsR0FBRyxZQUFZLENBQUMsd0NBQXdDLENBQUUsVUFBVSxDQUFFLENBQUM7SUFvRy9GLFNBQVMsS0FBSyxDQUFFLEVBQVc7UUFFdkIsT0FBTyxFQUFFLENBQUMsSUFBSSxFQUFrQixDQUFDO0lBQ3JDLENBQUM7SUFFRCxTQUFTLGVBQWUsQ0FBRSxJQUFxQjtRQUUzQyxPQUFPLGdCQUFnQixDQUFDLGlCQUFpQixDQUFFLElBQUksQ0FBRSxDQUFDO0lBQ3RELENBQUM7SUFHRCxTQUFTLFlBQVksQ0FBRSxDQUFjLEVBQUUsQ0FBYztRQUdqRCxNQUFNLEdBQUcsR0FBSyxDQUF3QixDQUFDLEtBQUssSUFBTSxDQUF5QixDQUFDLFlBQVksSUFBSSxDQUFDLENBQUMsTUFBTSxDQUFDO1FBQ3JHLE1BQU0sR0FBRyxHQUFLLENBQXdCLENBQUMsS0FBSyxJQUFNLENBQXlCLENBQUMsWUFBWSxJQUFJLENBQUMsQ0FBQyxNQUFNLENBQUM7UUFDckcsT0FBTyxHQUFHLEdBQUcsR0FBRyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBRSxHQUFHLEdBQUcsR0FBRyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBRSxDQUFDO0lBQ2xELENBQUM7SUFHRCxNQUFNLFlBQVksR0FBRyxFQUFFLENBQUM7SUFHeEIsTUFBTSxVQUFVLEdBQUksc0JBQXNCLENBQUM7SUFDM0MsTUFBTSxTQUFTLEdBQUsscUJBQXFCLENBQUM7SUFDMUMsTUFBTSxTQUFTLEdBQUsscUJBQXFCLENBQUM7SUFDMUMsTUFBTSxXQUFXLEdBQUcsMEJBQTBCLENBQUM7SUFFL0MsTUFBTSxvQkFBb0IsR0FBSSxjQUFjLENBQUM7SUFDN0MsTUFBTSxxQkFBcUIsR0FBRyxlQUFlLENBQUM7SUFHOUMsTUFBTSxrQkFBa0IsR0FBRyxDQUFFLENBQUMsRUFBRSxDQUFDLEVBQUUsQ0FBQyxFQUFFLENBQUMsQ0FBRSxDQUFDO0lBSTFDLE1BQU0sbUJBQW1CLEdBQUcsRUFBRSxDQUFDO0lBQy9CLE1BQU0sbUJBQW1CLEdBQUcsRUFBRSxDQUFDO0lBQy9CLE1BQU0sdUJBQXVCLEdBQUcsQ0FBQyxDQUFDO0lBR2xDLE1BQU0sWUFBWSxHQUFpRTtRQUMvRSxnQkFBZ0IsRUFBRSxDQUFFLENBQUMsRUFBRSxDQUFDLEVBQUcsRUFBRSxDQUFDLGVBQWUsQ0FBRSxDQUFDLENBQUUsR0FBRyxlQUFlLENBQUUsQ0FBQyxDQUFFO1FBQ3pFLGdCQUFnQixFQUFFLENBQUUsQ0FBQyxFQUFFLENBQUMsRUFBRyxFQUFFLENBQUMsZUFBZSxDQUFFLENBQUMsQ0FBRSxHQUFHLGVBQWUsQ0FBRSxDQUFDLENBQUU7UUFDekUsTUFBTSxFQUFZLENBQUUsQ0FBQyxFQUFFLENBQUMsRUFBRyxFQUFFLENBQUMsQ0FBQyxDQUFDLElBQUksQ0FBQyxXQUFXLEVBQUUsQ0FBQyxhQUFhLENBQUUsQ0FBQyxDQUFDLElBQUksQ0FBQyxXQUFXLEVBQUUsQ0FBRTtLQUMzRixDQUFDO0lBRUYsTUFBTSxZQUFZLEdBQUcsZ0JBQWdCLENBQUM7SUFDdEMsTUFBTSxzQkFBc0IsR0FBRywyQkFBMkIsQ0FBQztJQUUzRCxJQUFJLFlBQVksR0FBbUIsSUFBSSxDQUFDO0lBQ3hDLElBQUksY0FBYyxHQUFHLEVBQUUsQ0FBQztJQUN4QixNQUFNLGNBQWMsR0FBYyxFQUFFLENBQUM7SUFXckMsSUFBSSxnQkFBZ0IsR0FBcUIsRUFBRSxDQUFDO0lBQzVDLElBQUksZ0JBQWdCLEdBQXFCLEVBQUUsQ0FBQztJQUU1QyxJQUFJLGlCQUFpQixHQUFHLEtBQUssQ0FBQztJQVM5QixNQUFNLGNBQWMsR0FBb0I7UUFDcEM7WUFDSSxHQUFHLEVBQUUsTUFBTTtZQUNYLEtBQUssRUFBRSx5QkFBeUI7WUFDaEMsV0FBVyxFQUFFLEdBQUcsRUFBRSxDQUFDLElBQUk7WUFDdkIsSUFBSSxFQUFFLENBQUUsRUFBRSxFQUFHLEVBQUUsQ0FBQyxjQUFjLENBQUUsRUFBRSxFQUFFLFVBQVUsQ0FBRTtTQUNuRDtRQUNEO1lBQ0ksR0FBRyxFQUFFLFdBQVc7WUFDaEIsS0FBSyxFQUFFLDhCQUE4QjtZQUNyQyxXQUFXLEVBQUUsQ0FBRSxFQUFFLEVBQUcsRUFBRSxDQUFDLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxpQkFBaUIsQ0FBQyxJQUFJLENBQUUsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxDQUFDLENBQUMsUUFBUSxDQUFFO1lBQzVFLElBQUksRUFBRSxDQUFFLEVBQUUsRUFBRyxFQUFFLENBQUMsU0FBUyxDQUFFLEVBQUUsRUFBRSxvQkFBb0IsQ0FBRSxFQUFFLENBQUUsQ0FBRTtTQUM5RDtRQUNEO1lBQ0ksR0FBRyxFQUFFLE9BQU87WUFDWixLQUFLLEVBQUUsMEJBQTBCO1lBQ2pDLFdBQVcsRUFBRSxDQUFFLEVBQUUsRUFBRyxFQUFFLENBQUMsS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLGlCQUFpQixDQUFDLElBQUksQ0FBRSxDQUFDLENBQUMsRUFBRSxDQUFDLENBQUMsQ0FBQyxLQUFLLENBQUU7WUFDekUsSUFBSSxFQUFFLENBQUUsRUFBRSxFQUFHLEVBQUUsQ0FBQyxTQUFTLENBQUUsRUFBRSxFQUFFLGdCQUFnQixDQUFFLEVBQUUsQ0FBRSxDQUFFO1NBQzFEO1FBQ0Q7WUFDSSxHQUFHLEVBQUUsUUFBUTtZQUNiLEtBQUssRUFBRSwyQkFBMkI7WUFDbEMsV0FBVyxFQUFFLENBQUUsRUFBRSxFQUFHLEVBQUUsQ0FBQyxLQUFLLENBQUUsRUFBRSxDQUFFLENBQUMsaUJBQWlCLENBQUMsTUFBTSxHQUFHLENBQUM7WUFDL0QsSUFBSSxFQUFFLENBQUUsRUFBRSxFQUFHLEVBQUUsQ0FBQyxjQUFjLENBQUUsRUFBRSxFQUFFLFdBQVcsQ0FBRTtTQUNwRDtLQUNKLENBQUM7SUFhRixNQUFNLFdBQVcsR0FBa0I7UUFDL0I7WUFDSSxFQUFFLEVBQUUsVUFBVTtZQUNkLE1BQU0sRUFBSyxDQUFFLEVBQUUsRUFBRyxFQUFFLENBQUMsZUFBZSxDQUFFLEVBQUUsQ0FBRTtZQUMxQyxTQUFTLEVBQUUsQ0FBRSxFQUFFLEVBQUcsRUFBRSxDQUFDLGVBQWUsQ0FBRSxFQUFFLENBQUU7U0FDN0M7UUFDRDtZQUVJLEVBQUUsRUFBRSxTQUFTO1lBQ2IsZUFBZSxFQUFFLElBQUk7WUFDckIsTUFBTSxFQUFLLENBQUUsRUFBRSxFQUFHLEVBQUUsQ0FBQyxnQkFBZ0IsQ0FBRSxFQUFFLEVBQUUsS0FBSyxDQUFFO1lBQ2xELFNBQVMsRUFBRSxDQUFFLEVBQUUsRUFBRSxjQUFjLEVBQUcsRUFBRSxDQUFDLGdCQUFnQixDQUFFLEVBQUUsRUFBRSxjQUFjLENBQUU7U0FDOUU7UUFDRDtZQUNJLEVBQUUsRUFBRSxTQUFTO1lBQ2IsTUFBTSxFQUFLLENBQUUsRUFBRSxFQUFHLEVBQUUsQ0FBQyxjQUFjLENBQUUsRUFBRSxDQUFFO1lBQ3pDLFNBQVMsRUFBRSxDQUFFLEVBQUUsRUFBRyxFQUFFLENBQUMsZ0JBQWdCLENBQUUsRUFBRSxDQUFFO1NBQzlDO1FBQ0Q7WUFDSSxFQUFFLEVBQUUsV0FBVztZQUNmLE1BQU0sRUFBSyxDQUFFLEVBQUUsRUFBRyxFQUFFLENBQUMsbUJBQW1CLENBQUUsRUFBRSxDQUFFO1lBQzlDLFNBQVMsRUFBRSxDQUFFLEVBQUUsRUFBRyxFQUFFLENBQUMsbUJBQW1CLENBQUUsRUFBRSxDQUFFO1NBQ2pEO0tBQ0osQ0FBQztJQUVGLFNBQWdCLFVBQVU7UUFFdEIsTUFBTSxFQUFFLEdBQUcsQ0FBQyxDQUFDLGVBQWUsRUFBRSxDQUFDO1FBRS9CLEVBQUUsQ0FBQyxrQkFBa0IsQ0FBRSxLQUFLLENBQUUsQ0FBQztRQUMvQix5QkFBeUIsQ0FBRSxFQUFFLENBQUUsQ0FBQztRQUVoQyxNQUFNLEtBQUssR0FBRyxLQUFLLENBQUUsRUFBRSxDQUFFLENBQUM7UUFHMUIsTUFBTSxVQUFVLEdBQUcsS0FBSyxDQUFDLHNCQUFzQixDQUFDO1FBQ2hELElBQUssVUFBVSxFQUNmO1lBQ0ksQ0FBQyxDQUFDLGVBQWUsQ0FBRSxVQUFVLENBQUUsQ0FBQztZQUNoQyxLQUFLLENBQUMsc0JBQXNCLEdBQUcsSUFBSSxDQUFDO1NBQ3ZDO1FBQ0QsSUFBSyxvQkFBb0IsRUFDekI7WUFDSSxDQUFDLENBQUMsZUFBZSxDQUFFLG9CQUFvQixDQUFFLENBQUM7WUFDMUMsb0JBQW9CLEdBQUcsSUFBSSxDQUFDO1NBQy9CO1FBRUQsTUFBTSxZQUFZLEdBQUssRUFBRSxDQUFDLElBQUksRUFBNEQsQ0FBRSxzQkFBc0IsQ0FBRSxDQUFDO1FBQ3JILElBQUssWUFBWSxFQUNqQjtZQUNJLENBQUMsQ0FBQyxlQUFlLENBQUUsWUFBWSxDQUFFLENBQUM7WUFDaEMsRUFBRSxDQUFDLElBQUksRUFBNEQsQ0FBRSxzQkFBc0IsQ0FBRSxHQUFHLElBQUksQ0FBQztTQUMxRztRQUdELElBQUssS0FBSyxDQUFDLGlCQUFpQixFQUM1QjtZQUNJLEtBQUssQ0FBQyxpQkFBaUIsQ0FBQyxPQUFPLENBQUUsQ0FBRSxDQUFRLEVBQUcsRUFBRSxDQUFDLFlBQVksQ0FBQyxvQkFBb0IsQ0FBRSxDQUFDLENBQUUsQ0FBRSxDQUFDO1lBQzFGLEtBQUssQ0FBQyxpQkFBaUIsR0FBRyxFQUFFLENBQUM7U0FDaEM7UUFFRCxZQUFZLENBQUMsZUFBZSxFQUFFLENBQUM7UUFDL0IsWUFBWSxDQUFDLG9CQUFvQixFQUFFLENBQUM7UUFDcEMsQ0FBQyxDQUFDLGFBQWEsQ0FBRSxxQkFBcUIsRUFBRSx5QkFBeUIsRUFBRSxPQUFPLENBQUUsQ0FBQztRQUM3RSxDQUFDLENBQUMsYUFBYSxDQUFFLHNCQUFzQixFQUFFLEVBQUUsQ0FBRSxDQUFDO1FBQzlDLENBQUMsQ0FBQyxhQUFhLENBQUUsa0JBQWtCLEVBQUUsRUFBRSxDQUFFLENBQUM7SUFDOUMsQ0FBQztJQXpDZSwwQkFBVSxhQXlDekIsQ0FBQTtJQUdELFNBQVMsZ0JBQWdCLENBQUUsRUFBVyxFQUFFLE1BQWM7UUFFbEQsSUFBSyxDQUFDLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxpQkFBaUI7WUFDL0IsS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLGlCQUFpQixHQUFHLEVBQUUsQ0FBQztRQUV2QyxLQUFLLENBQUUsRUFBRSxDQUFFLENBQUMsaUJBQWlCLENBQUMsSUFBSSxDQUFFLE1BQU0sQ0FBRSxDQUFDO1FBQzdDLE9BQU8sTUFBTSxDQUFDO0lBQ2xCLENBQUM7SUFFRCxTQUFTLGVBQWU7UUFHMUIsSUFBSyxDQUFDLFlBQVksQ0FBQyxlQUFlLEVBQUUsRUFDcEM7WUFDVSxVQUFVLEVBQUUsQ0FBQztZQUN0QixPQUFPO1NBQ1A7UUFFSyxJQUFJLE9BQU8sR0FBRyxzQkFBc0IsQ0FBQyxPQUFPLENBQUMsQ0FBQyxDQUFDLHNCQUFzQixDQUFDLE9BQU8sQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUE7UUFFbEYsSUFBSSxPQUFPLEdBQUcsQ0FBQyxFQUNmO1lBQ0ksVUFBVSxFQUFFLENBQUM7WUFDdEIsT0FBTztTQUNEO1FBRUQsTUFBTSxFQUFFLEdBQUcsQ0FBQyxDQUFDLGVBQWUsRUFBRSxDQUFDO1FBQy9CLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxpQkFBaUIsR0FBSSxFQUFFLENBQUM7UUFDcEMsS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLGlCQUFpQixHQUFJLEVBQUUsQ0FBQztRQUNwQyxLQUFLLENBQUUsRUFBRSxDQUFFLENBQUMsV0FBVyxHQUFHLElBQUksQ0FBQztRQUkvQiwrQkFBK0IsRUFBRSxDQUFDO0lBQ3RDLENBQUM7SUFFSixTQUFnQixJQUFJO1FBRWIsSUFBSSxFQUFFLEdBQUcsQ0FBQyxDQUFDLGVBQWUsRUFBRSxDQUFDO1FBRW5DLElBQUssQ0FBQyxZQUFZLENBQUMsZUFBZSxFQUFFLEVBQ3BDO1lBQ1UsVUFBVSxFQUFFLENBQUM7WUFDdEIsT0FBTztTQUNQO1FBRUssSUFBSSxPQUFPLEdBQUcsc0JBQXNCLENBQUMsT0FBTyxDQUFDLENBQUMsQ0FBQyxzQkFBc0IsQ0FBQyxPQUFPLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFBO1FBRWxGLElBQUksT0FBTyxHQUFHLENBQUMsRUFDZjtZQUNJLFVBQVUsRUFBRSxDQUFDO1lBQ3RCLE9BQU87U0FDRDtRQUVELEVBQUUsQ0FBQyxxQkFBcUIsQ0FBRSwwQkFBMEIsQ0FBRSxDQUFDLEtBQUssQ0FBQyxlQUFlO1lBQ3hFLDBEQUEwRCxHQUFHLE9BQU8sR0FBRyxTQUFTLENBQUM7UUFHckYsS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLHNCQUFzQixHQUFHLEVBQUUsQ0FBQztRQUN4QyxJQUFLLENBQUMsV0FBVyxDQUFDLG1DQUFtQyxDQUNqRCxzQkFBc0IsQ0FBQyxVQUFVLEVBQ2pDLFlBQVksQ0FBQyxpQ0FBaUMsQ0FDMUMsaUJBQWlCLEVBQ2pCLHNCQUFzQixDQUFDLFVBQVUsQ0FBQyxDQUFDLENBQUMsQ0FDM0MsQ0FBQztZQUNFLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxzQkFBc0IsQ0FBQyxJQUFJLENBQUUsc0JBQXNCLENBQUMsdUJBQXVCLENBQUUsQ0FBQztRQUM5RixJQUFLLENBQUMsV0FBVyxDQUFDLG1DQUFtQyxDQUNqRCxzQkFBc0IsQ0FBQyxVQUFVLEVBQ2pDLHFDQUFxQyxDQUFFO1lBQ3ZDLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxzQkFBc0IsQ0FBQyxJQUFJLENBQUUsc0JBQXNCLENBQUMsd0JBQXdCLENBQUUsQ0FBQztRQUUvRixJQUFJLGtCQUFrQixHQUFHLENBQUMsQ0FBQztRQUMzQix1QkFBdUIsQ0FBQyxPQUFPLENBQUUsQ0FBQyxFQUFFLEVBQUUsRUFBRTtZQUNwQyxFQUFFLENBQUMsU0FBUyxDQUFDLE9BQU8sQ0FBRSxDQUFDLEdBQUcsRUFBRSxFQUFFO2dCQUMxQixJQUFLLEdBQUcsQ0FBQyxVQUFVLENBQUMsTUFBTSxHQUFHLENBQUM7b0JBQzFCLGtCQUFrQixHQUFHLEdBQUcsQ0FBQyxVQUFVLENBQUMsQ0FBQyxDQUFDLENBQUM7WUFDL0MsQ0FBQyxDQUFFLENBQUE7UUFDUCxDQUFDLENBQUUsQ0FBQztRQUNKLElBQUssa0JBQWtCLElBQUksQ0FBQyxXQUFXLENBQUMsbUNBQW1DLENBQ3ZFLHNCQUFzQixDQUFDLFVBQVUsRUFDakMsWUFBWSxDQUFDLGlDQUFpQyxDQUMxQyxpQkFBaUIsRUFDakIsa0JBQWtCLENBQ3pCLENBQUM7WUFDRSxLQUFLLENBQUUsRUFBRSxDQUFFLENBQUMsc0JBQXNCLENBQUMsSUFBSSxDQUFFLHNCQUFzQixDQUFDLHdCQUF3QixDQUFFLENBQUM7UUFDL0YsNEJBQTRCLENBQUMsT0FBTyxDQUFFLENBQUMsR0FBRyxFQUFFLEVBQUU7WUFDMUMsSUFBSyxDQUFDLFdBQVcsQ0FBQyxtQ0FBbUMsQ0FBRSxzQkFBc0IsQ0FBQyxVQUFVLEVBQ3hGLFlBQVksQ0FBQyxpQ0FBaUMsQ0FDMUMsa0JBQWtCLEVBQ2xCLEdBQUcsQ0FBQyxVQUFVLENBQUMsQ0FBQyxDQUFDLENBQUMsWUFBWSxDQUNqQyxDQUFFO2dCQUNDLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxzQkFBc0IsQ0FBQyxJQUFJLENBQUUsR0FBRyxDQUFDLG1CQUFtQixDQUFFLENBQUM7UUFDM0UsQ0FBQyxDQUFFLENBQUM7UUFFSixJQUFJLENBQUMsS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLHNCQUFzQixJQUFJLENBQUUsS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLHNCQUFzQixDQUFDLE1BQU0sR0FBRyxDQUFDLENBQUUsRUFDNUY7WUFFSSxDQUFDLENBQUMsZUFBZSxFQUFFLENBQUMsV0FBVyxDQUFFLGNBQWMsRUFBRSxJQUFJLENBQUUsQ0FBQztZQUV4RCxZQUFZLENBQUUsRUFBRSxFQUFFLHdCQUF3QixDQUFDLENBQUM7WUFFNUMsS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLHNCQUFzQixHQUFHLENBQUMsQ0FBQyxRQUFRLENBQUUsQ0FBQyxFQUFFLEdBQUUsRUFBRTtnQkFFcEQsWUFBWSxDQUFDLGtCQUFrQixDQUMzQixDQUFDLENBQUMsUUFBUSxDQUFFLGlDQUFpQyxDQUFFLEVBQy9DLENBQUMsQ0FBQyxRQUFRLENBQUUsa0NBQWtDLENBQUUsRUFDaEQsRUFBRSxFQUNGLEdBQUcsRUFBRSxDQUFDLENBQUMsQ0FBQyxhQUFhLENBQUUsa0JBQWtCLENBQUUsQ0FDOUMsQ0FBQztnQkFFRixVQUFVLEVBQUUsQ0FBQztZQUNqQixDQUFDLENBQUMsQ0FBQTtZQUVGLE9BQU87U0FDVjtRQUlDLEVBQUUsQ0FBQyxxQkFBcUIsQ0FBRSwwQkFBMEIsQ0FBdUIsQ0FBQyxZQUFZLENBQUUsRUFBRSxDQUFDLHFCQUFxQixDQUFFLHdCQUF3QixDQUFFLENBQUUsQ0FBQztRQUVuSixFQUFFLENBQUMscUJBQXFCLENBQUUsZ0NBQWdDLENBQUUsQ0FBQyxRQUFRLENBQUUsTUFBTSxDQUFFLENBQUM7UUFFaEYsa0JBQWtCLENBQUUsRUFBRSxDQUFFLENBQUM7UUFDekIsb0JBQW9CLENBQUUsRUFBRSxDQUFFLENBQUM7UUFDM0IsY0FBYyxDQUFFLEVBQUUsRUFBRSxPQUFPLENBQUUsQ0FBQztRQUM5QixpQkFBaUIsQ0FBRSxFQUFFLENBQUUsQ0FBQztRQUN4Qiw4QkFBOEIsQ0FBRSxFQUFFLENBQUUsQ0FBQztRQUNyQyxrQkFBa0IsQ0FBRSxFQUFFLENBQUUsQ0FBQztRQUV6QixJQUFLLENBQUMsS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLGNBQWMsSUFBSSxLQUFLLENBQUUsRUFBRSxDQUFFLENBQUMsY0FBYyxDQUFDLE1BQU0sR0FBRyxDQUFDO1lBQ3JFLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxjQUFjLEdBQUcsYUFBYSxFQUFFLENBQUM7UUFFakQsUUFBUSxDQUFFLEVBQUUsRUFBRSxNQUFNLENBQUUsQ0FBQztRQUN2QixjQUFjLENBQUUsRUFBRSxDQUFFLENBQUM7UUFFckIsWUFBWSxDQUFDLElBQUksQ0FBQyxrQkFBa0IsQ0FBRSxFQUFFLEVBQUUsY0FBYyxFQUFFLEdBQUUsRUFBRTtZQUMxRCxNQUFNLFFBQVEsR0FBRyxZQUFZLENBQUMsSUFBSSxDQUFDLGFBQWEsRUFBRSxDQUFDO1lBQ25ELEVBQUUsQ0FBQyxvQkFBb0IsQ0FBRSxZQUFZLEVBQUUsUUFBUSxDQUFDLENBQUM7WUFDakQsRUFBRSxDQUFDLG9CQUFvQixDQUFFLFlBQVksRUFBRSxZQUFZLENBQUMsSUFBSSxDQUFDLGFBQWEsRUFBRSxDQUFDLENBQUM7WUFDMUUsRUFBRSxDQUFDLHFCQUFxQixDQUFFLDBCQUEwQixDQUFFLENBQUMsV0FBVyxDQUFFLE1BQU0sRUFBRSxRQUFRLEdBQUcsQ0FBQyxDQUFFLENBQUM7WUFDM0YsRUFBRSxDQUFDLHFCQUFxQixDQUFFLDBCQUEwQixDQUFFLENBQUMsWUFBWSxDQUFFLGNBQWMsQ0FBQyxDQUFDO1FBQ3pGLENBQUMsQ0FBQyxDQUFDO0lBQ1YsQ0FBQztJQTFHZSxvQkFBSSxPQTBHbkIsQ0FBQTtJQUVFLFNBQVMsdUJBQXVCLENBQUUsYUFBcUIsRUFBRSxnQkFBeUIsRUFBRSxFQUFVO1FBSTFGLE1BQU0sVUFBVSxHQUFHLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxzQkFBc0IsQ0FBQztRQUN0RCxJQUFJLFVBQVUsRUFDZDtZQUNJLE1BQU0sS0FBSyxHQUFHLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQztZQUUxQixLQUFLLENBQUMsc0JBQXNCLEdBQUcsS0FBSyxDQUFDLHNCQUFzQixDQUFDLE1BQU0sQ0FBRSxDQUFDLEVBQVMsRUFBRSxFQUFFLENBQUMsRUFBRSxJQUFJLGFBQWEsQ0FBRSxDQUFDO1lBQ3pHLElBQUssS0FBSyxDQUFDLHNCQUFzQixDQUFDLE1BQU0sR0FBRyxDQUFDLEVBQzVDO2dCQUVJLE9BQU87YUFDVjtZQUVELENBQUMsQ0FBQyxlQUFlLENBQUUsVUFBVSxDQUFFLENBQUM7WUFDaEMsS0FBSyxDQUFDLHNCQUFzQixHQUFHLElBQUksQ0FBQztZQUNwQyxXQUFXLEVBQUUsQ0FBQztZQUNkLElBQUksRUFBRSxDQUFDO1lBQ1AsT0FBTztTQUNWO1FBRUQsbUJBQW1CLENBQUUsRUFBRSxDQUFFLENBQUM7UUFFMUIsSUFBSyxnQkFBZ0IsRUFDckI7WUFDSSxJQUFLLGFBQWEsSUFBSSxzQkFBc0IsQ0FBQyx1QkFBdUI7Z0JBQ2hFLGFBQWEsSUFBSSxzQkFBc0IsQ0FBQyx3QkFBd0I7Z0JBQ2hFLGFBQWEsSUFBSSxzQkFBc0IsQ0FBQyx3QkFBd0IsRUFDcEU7Z0JBQ0ksa0JBQWtCLENBQUUsRUFBRSxDQUFFLENBQUM7YUFDNUI7aUJBQ0ksSUFBSyxtQ0FBbUMsQ0FBQyxRQUFRLENBQUUsYUFBYSxDQUFFLEVBQ3ZFO2dCQUNJLG9CQUFvQixDQUFFLEVBQUUsQ0FBRSxDQUFDO2FBQzlCO1lBRUQsbUJBQW1CLENBQUUsRUFBRSxFQUFFLElBQUksQ0FBRSxDQUFDO1lBR2hDLFlBQVksQ0FBQyxJQUFJLENBQUMsVUFBVSxDQUFFLENBQUUsTUFBTSxFQUFHLEVBQUU7Z0JBQ3ZDLE1BQU0sSUFBSSxHQUFHLGFBQWEsQ0FBRSxFQUFFLEVBQUUsTUFBTSxDQUFFLENBQUM7Z0JBQ3pDLE9BQU8sSUFBSSxDQUFDLENBQUMsQ0FBQyxlQUFlLENBQUUsSUFBSSxDQUFFLENBQUMsQ0FBQyxDQUFDLFNBQVMsQ0FBQztZQUN0RCxDQUFDLENBQUMsQ0FBQztTQUNOO0lBQ0wsQ0FBQztJQUVELFNBQVMsYUFBYSxDQUFFLEVBQVcsRUFBRSxNQUFjO1FBRS9DLE1BQU0sS0FBSyxHQUFHLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQztRQUMxQixPQUFPLEtBQUssQ0FBQyxpQkFBaUIsQ0FBQyxJQUFJLENBQUUsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxDQUFDLENBQUMsTUFBTSxLQUFLLE1BQU0sQ0FBRTtlQUN4RCxLQUFLLENBQUMsaUJBQWlCLENBQUMsSUFBSSxDQUFFLENBQUMsQ0FBQyxFQUFFLENBQUMsQ0FBQyxDQUFDLE1BQU0sS0FBSyxNQUFNLENBQUUsQ0FBQztJQUNwRSxDQUFDO0lBR0QsU0FBUyxtQkFBbUIsQ0FBRSxFQUFVLEVBQUUsaUJBQXlCLEtBQUs7UUFFcEUsV0FBVyxFQUFFLEVBQUUsU0FBUyxFQUFFLENBQUUsRUFBRSxFQUFFLGNBQWMsQ0FBRSxDQUFDO0lBQ3JELENBQUM7SUFFRCxTQUFTLCtCQUErQjtRQUVwQyxtQ0FBbUMsQ0FBQyxPQUFPLENBQUUsQ0FBQyxFQUFFLEVBQUUsRUFBRSxDQUFDLFFBQVEsQ0FBQyxxQkFBcUIsQ0FBRSxFQUFFLEVBQUUsSUFBSSxDQUFFLENBQUUsQ0FBQztJQUN0RyxDQUFDO0lBRUQsU0FBZ0IsbUJBQW1CLENBQUUsRUFBVTtRQUUzQyxJQUFLLENBQUMsRUFBRSxJQUFJLENBQUMsRUFBRSxDQUFDLE9BQU8sRUFBRTtZQUFHLE9BQU87UUFFbkMseUJBQXlCLENBQUUsRUFBRSxDQUFFLENBQUM7UUFFaEMsK0JBQStCLEVBQUUsQ0FBQztRQUNsQyxLQUFLLENBQUUsRUFBRSxDQUFFLENBQUMseUJBQXlCLEdBQUcsQ0FBQyxDQUFDLFFBQVEsQ0FBRSxHQUFHLEVBQUUsR0FBRSxFQUFFLENBQUMsbUJBQW1CLENBQUUsRUFBRSxDQUFFLENBQUUsQ0FBQztJQUM5RixDQUFDO0lBUmUsbUNBQW1CLHNCQVFsQyxDQUFBO0lBRUQsU0FBZ0IseUJBQXlCLENBQUUsRUFBVTtRQUVqRCxNQUFNLE1BQU0sR0FBRyxLQUFLLENBQUUsRUFBRSxDQUFFLENBQUMseUJBQXlCLENBQUM7UUFDckQsSUFBSSxNQUFNLEVBQ1Y7WUFDSSxDQUFDLENBQUMsZUFBZSxDQUFFLE1BQU0sQ0FBRSxDQUFDO1lBQzVCLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyx5QkFBeUIsR0FBRyxJQUFJLENBQUM7U0FDaEQ7SUFDTCxDQUFDO0lBUmUseUNBQXlCLDRCQVF4QyxDQUFBO0lBRUQsU0FBUyxrQkFBa0IsQ0FBRSxFQUFVO1FBRW5DLGlCQUFpQixDQUFFLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxpQkFBaUIsQ0FBRSxDQUFDO1FBQ25ELEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxXQUFXLEdBQUcsSUFBSSxDQUFDO0lBQ25DLENBQUM7SUFHRCxTQUFTLGlCQUFpQixDQUFFLE1BQTJCO1FBRW5ELE1BQU0sR0FBRyxHQUFHLFdBQVcsQ0FBRSxNQUFNLENBQUUsQ0FBQztRQUNsQyxNQUFNLEdBQUcsR0FBRyxDQUFFLEtBQTZCLEVBQUcsRUFBRSxDQUM1QyxzQkFBc0IsQ0FBRSxNQUFNLEVBQUUsR0FBRyxDQUFDLEdBQUcsQ0FBRSxLQUFLLENBQUMsS0FBSyxDQUF1QixFQUFFLEtBQUssRUFBRSxlQUFlLENBQUUsQ0FBQztRQUUxRyx1QkFBdUIsQ0FBQyxPQUFPLENBQUUsSUFBSSxDQUFDLEVBQUU7WUFDcEMsSUFBSSxDQUFDLFVBQVUsQ0FBQyxPQUFPLENBQUUsRUFBRSxDQUFDLEVBQUUsQ0FDMUIsR0FBRyxDQUFFLEVBQUUsS0FBSyxFQUFFLEVBQUUsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLEtBQUssRUFBRSxLQUFLLEVBQUUsTUFBTSxFQUFFLElBQUksQ0FBQyxNQUFNLEVBQUUsSUFBSSxFQUFFLElBQUksQ0FBQyxJQUFJLEVBQUUsVUFBVSxFQUFFLEtBQUssRUFBRSxDQUFFLENBQUUsQ0FBQztZQUVuSCxJQUFJLENBQUMsT0FBTyxDQUFDLE9BQU8sQ0FBRSxNQUFNLENBQUMsRUFBRSxDQUMzQixNQUFNLENBQUMsVUFBVSxDQUFDLE9BQU8sQ0FBRSxFQUFFLENBQUMsRUFBRSxDQUM1QixHQUFHLENBQUUsRUFBRSxLQUFLLEVBQUUsRUFBRSxFQUFFLFFBQVEsRUFBRSxJQUFJLEVBQUUsS0FBSyxFQUFFLEtBQUssRUFBRSxNQUFNLEVBQUUsSUFBSSxDQUFDLE1BQU0sRUFBRSxJQUFJLEVBQUUsSUFBSSxDQUFDLElBQUksRUFBRSxVQUFVLEVBQUUsTUFBTSxDQUFDLElBQUksRUFBRSxVQUFVLEVBQUUsTUFBTSxDQUFDLElBQUksRUFBRSxVQUFVLEVBQUUsS0FBSyxFQUFFLENBQUUsQ0FBRSxDQUFFLENBQUM7WUFFMUssSUFBSSxDQUFDLFNBQVMsQ0FBQyxPQUFPLENBQUUsTUFBTSxDQUFDLEVBQUUsQ0FDN0IsTUFBTSxDQUFDLFVBQVUsQ0FBQyxPQUFPLENBQUUsRUFBRSxDQUFDLEVBQUUsQ0FDNUIsR0FBRyxDQUFFLEVBQUUsS0FBSyxFQUFFLEVBQUUsRUFBRSxRQUFRLEVBQUUsSUFBSSxFQUFFLEtBQUssRUFBRSxLQUFLLEVBQUUsTUFBTSxFQUFFLElBQUksQ0FBQyxNQUFNLEVBQUUsSUFBSSxFQUFFLElBQUksQ0FBQyxJQUFJLEVBQUUsVUFBVSxFQUFFLE1BQU0sQ0FBQyxJQUFJLEVBQUUsVUFBVSxFQUFFLE1BQU0sQ0FBQyxJQUFJLEVBQUUsVUFBVSxFQUFFLElBQUksRUFBRSxDQUFFLENBQUUsQ0FBRSxDQUFDO1FBQzdLLENBQUMsQ0FBQyxDQUFDO1FBRUgsc0JBQXNCLENBQUMsVUFBVSxDQUFDLE9BQU8sQ0FBRSxFQUFFLENBQUMsRUFBRSxDQUM1QyxHQUFHLENBQUUsRUFBRSxLQUFLLEVBQUUsRUFBRSxFQUFFLFFBQVEsRUFBRSxLQUFLLEVBQUUsS0FBSyxFQUFFLElBQUksRUFBRSxVQUFVLEVBQUUsc0JBQXNCLENBQUMsUUFBUSxHQUFHLEdBQUcsR0FBRyxzQkFBc0IsQ0FBQyxZQUFZLEVBQUUsQ0FBRSxDQUFFLENBQUM7SUFDdEosQ0FBQztJQUVELFNBQVMsb0JBQW9CLENBQUUsRUFBVztRQUV0QyxNQUFNLFVBQVUsR0FBaUMsNEJBQTRCLENBQUM7UUFDOUUsTUFBTSxZQUFZLEdBQUksV0FBVyxDQUFFLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxpQkFBaUIsQ0FBRSxDQUFDO1FBQ25FLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxXQUFXLEdBQUcsSUFBSSxDQUFDO1FBRS9CLFVBQVUsQ0FBQyxPQUFPLENBQUUsS0FBSyxDQUFDLEVBQUU7WUFFeEIsS0FBSyxDQUFDLFVBQVUsQ0FBQyxPQUFPLENBQUUsRUFBRSxDQUFDLEVBQUU7Z0JBRzNCLE1BQU0sS0FBSyxHQUE0QjtvQkFDbkMsUUFBUSxFQUFFLEtBQUssQ0FBQyxRQUFRO29CQUN4QixtQkFBbUIsRUFBRSxLQUFLLENBQUMsbUJBQW1CO29CQUM5QyxLQUFLLEVBQUUsS0FBSyxDQUFDLEtBQUs7b0JBQ2xCLFlBQVksRUFBRSxFQUFFLENBQUMsWUFBWTtvQkFDN0IsT0FBTyxFQUFFLEVBQUUsQ0FBQyxPQUFPO29CQUNuQixPQUFPLEVBQUUsRUFBRSxDQUFDLE9BQU87b0JBQ25CLFFBQVEsRUFBRSxFQUFFLENBQUMsUUFBUTtvQkFDckIsSUFBSSxFQUFFLEVBQUUsQ0FBQyxLQUFLO29CQUNkLElBQUksRUFBRSxFQUFFLENBQUMsSUFBSTtpQkFDaEIsQ0FBQTtnQkFFRCxzQkFBc0IsQ0FBRSxLQUFLLENBQUUsRUFBRSxDQUFFLENBQUMsaUJBQWlCLEVBQUUsWUFBWSxDQUFDLEdBQUcsQ0FBRSxFQUFFLENBQUMsWUFBWSxDQUF3QixFQUFFLEtBQUssRUFBRSxnQkFBZ0IsQ0FBRSxDQUFDO1lBQ2hKLENBQUMsQ0FBQyxDQUFDO1FBQ1AsQ0FBQyxDQUFDLENBQUM7SUFDUCxDQUFDO0lBRUQsU0FBUyxXQUFXLENBQUUsYUFBb0I7UUFFdEMsTUFBTSxlQUFlLEdBQUcsSUFBSSxHQUFHLEVBQUUsQ0FBQztRQUVsQyxJQUFJLGFBQWEsSUFBSyxhQUFhLENBQUMsTUFBTSxHQUFHLENBQUMsRUFDOUM7WUFDSSxLQUFLLElBQUksQ0FBQyxHQUFHLENBQUMsRUFBRSxDQUFDLEdBQUcsYUFBYSxDQUFDLE1BQU0sRUFBRSxDQUFDLEVBQUUsRUFDN0M7Z0JBQ0ksZUFBZSxDQUFDLEdBQUcsQ0FBRSxDQUFDLE9BQU8sSUFBSSxhQUFhLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUcsYUFBYSxDQUFDLENBQUMsQ0FBd0IsQ0FBQyxLQUFLLENBQUMsQ0FBQyxDQUFHLGFBQWEsQ0FBQyxDQUFDLENBQXlCLENBQUMsWUFBWSxFQUFFLGFBQWEsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDO2FBQ3JMO1NBQ0o7UUFFRCxPQUFPLGVBQWUsQ0FBQztJQUMzQixDQUFDO0lBRUQsU0FBUyxzQkFBc0IsQ0FDM0IsZUFBc0IsRUFDdEIsYUFBcUQsRUFDckQsS0FBdUQsRUFDdkQsWUFBc0I7UUFJdEIsSUFBSyxDQUFDLGFBQWEsRUFDbkI7WUFDSSxhQUFhLEdBQUcsWUFBWSxDQUFFLEtBQUssQ0FBRSxDQUFDO1lBQ3RDLGVBQWUsQ0FBQyxJQUFJLENBQUUsYUFBYSxDQUFFLENBQUM7U0FDekM7UUFFRCxlQUFlLENBQUUsYUFBYSxDQUFFLENBQUM7SUFDckMsQ0FBQztJQUVELFNBQVMsZUFBZSxDQUFFLElBQWlCO1FBRXZDLE1BQU0sQ0FBQyxNQUFNLENBQUUsSUFBSSxFQUFFLGdCQUFnQixDQUFDLFlBQVksQ0FBRSxJQUFJLENBQUMsTUFBTSxDQUFFLENBQUUsQ0FBQztJQUN4RSxDQUFDO0lBRUQsU0FBUyxlQUFlLENBQUUsS0FBNkI7UUFFbkQsTUFBTSxNQUFNLEdBQUcsWUFBWSxDQUFDLGlDQUFpQyxDQUFFLGlCQUFpQixFQUFFLEtBQUssQ0FBQyxLQUFLLENBQUUsQ0FBQztRQUNoRyxNQUFNLFNBQVMsR0FBRyxZQUFZLENBQUMsYUFBYSxDQUFFLE1BQU0sQ0FBRSxDQUFDO1FBRXZELE9BQU87WUFDSCxRQUFRLEVBQUUsS0FBSyxDQUFDLFFBQVE7WUFDeEIsS0FBSyxFQUFFLENBQUUsT0FBTyxJQUFJLEtBQUssQ0FBRSxDQUFDLENBQUMsQ0FBQyxLQUFLLENBQUMsS0FBSyxDQUFDLENBQUMsQ0FBQyxLQUFLO1lBQ2pELEtBQUssRUFBRyxLQUFLLENBQUMsS0FBSztZQUNuQixRQUFRLEVBQUUsQ0FBQyxDQUFDLFFBQVEsQ0FBRSxlQUFlLEdBQUcsS0FBSyxDQUFDLE1BQU0sQ0FBRTtZQUN0RCxNQUFNLEVBQUUsS0FBSyxDQUFDLE1BQU07WUFDcEIsT0FBTyxFQUFFLEtBQUssQ0FBQyxJQUFJO1lBQ25CLFVBQVUsRUFBRSxDQUFFLFlBQVksSUFBSSxLQUFLLENBQUUsQ0FBQyxDQUFDLENBQUMsS0FBSyxDQUFDLFVBQVUsQ0FBQyxDQUFDLENBQUMsRUFBRTtZQUM3RCxVQUFVLEVBQUUsQ0FBRSxZQUFZLElBQUksS0FBSyxDQUFFLENBQUMsQ0FBQyxDQUFDLEtBQUssQ0FBQyxVQUFVLENBQUMsQ0FBQyxDQUFDLEVBQUU7WUFDN0QsUUFBUSxFQUFFLEtBQUssQ0FBQyxRQUFRLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxRQUFRLENBQUUsa0JBQWtCLEdBQUcsS0FBSyxDQUFDLFVBQVUsQ0FBRSxDQUFDLENBQUMsQ0FBQyxFQUFFO1lBQ25GLE1BQU0sRUFBRSxNQUFNO1lBQ2QsTUFBTSxFQUFFLFNBQVM7WUFDakIsWUFBWSxFQUFFLENBQUMsQ0FBQyxRQUFRLENBQUUsMkJBQTJCLEdBQUcsU0FBUyxDQUFDO1lBQ2xFLElBQUksRUFBRSxZQUFZLENBQUMsV0FBVyxDQUFFLE1BQU0sQ0FBRTtZQUN4QyxXQUFXLEVBQUUsUUFBUSxDQUFDLGdCQUFnQixDQUFFLE1BQU0sQ0FBRTtZQUNoRCxRQUFRLEVBQUUsS0FBSyxDQUFDLFVBQVU7U0FDUixDQUFDO0lBQzNCLENBQUM7SUFFRCxTQUFTLGdCQUFnQixDQUFFLEtBQXlCO1FBRWhELE1BQU0sTUFBTSxHQUFHLFlBQVksQ0FBQyxpQ0FBaUMsQ0FBRSxrQkFBa0IsRUFBRSxLQUFLLENBQUMsWUFBWSxDQUFFLENBQUM7UUFFeEcsT0FBTztZQUNILFFBQVEsRUFBRSxLQUFLLENBQUMsUUFBUTtZQUN4QixtQkFBbUIsRUFBRSxLQUFLLENBQUMsbUJBQW1CO1lBQzlDLFlBQVksRUFBRSxLQUFLLENBQUMsWUFBWTtZQUNoQyxXQUFXLEVBQUUsUUFBUSxDQUFDLGdCQUFnQixDQUFFLE1BQU0sQ0FBRTtZQUNoRCxLQUFLLEVBQUUsS0FBSyxDQUFDLEtBQUs7WUFDbEIsT0FBTyxFQUFFLEtBQUssQ0FBQyxPQUFPO1lBQ3RCLE9BQU8sRUFBRSxLQUFLLENBQUMsT0FBTztZQUN0QixRQUFRLEVBQUUsS0FBSyxDQUFDLFFBQVE7WUFDeEIsSUFBSSxFQUFFLENBQUMsQ0FBQyxRQUFRLENBQUUsS0FBSyxDQUFDLElBQUksQ0FBRTtZQUM5QixNQUFNLEVBQUUsTUFBTTtZQUNkLElBQUksRUFBRSxDQUFDLENBQUMsUUFBUSxDQUFFLEtBQUssQ0FBQyxJQUFJLENBQUU7U0FDWCxDQUFDO0lBQzVCLENBQUM7SUFFRCxTQUFTLGlCQUFpQjtJQUc3QixDQUFDO0lBRUUsU0FBUyw4QkFBOEIsQ0FBRSxFQUFVO1FBRS9DLE1BQU0sY0FBYyxHQUFHLGFBQWEsQ0FBRSxFQUFFLENBQUUsQ0FBQztRQUMzQyxjQUFjLENBQUMsV0FBVyxDQUFFLFlBQVksQ0FBRSxDQUFDO1FBQzNDLGNBQWMsQ0FBQyxhQUFhLENBQUUsZUFBZSxFQUFFLEdBQUUsRUFBRSxDQUFDLGdCQUFnQixDQUFFLEVBQUUsRUFBRSxLQUFLLENBQUUsQ0FBRSxDQUFDO1FBRWxGLEVBQUUsQ0FBQyxxQkFBcUIsQ0FBRSxzQkFBc0IsQ0FBcUIsQ0FBQyxPQUFPLEdBQUcsSUFBSSxDQUFDO1FBQ3ZGLEVBQUUsQ0FBQyxxQkFBcUIsQ0FBRSw2QkFBNkIsQ0FBRSxDQUFDLFFBQVEsRUFBRSxDQUFDLE9BQU8sQ0FBRSxHQUFHLENBQUMsRUFBRSxDQUNoRixHQUFHLENBQUMsYUFBYSxDQUFFLFlBQVksRUFBRSxHQUFFLEVBQUUsQ0FBQyxnQkFBZ0IsQ0FBRSxFQUFFLEVBQUUsS0FBSyxDQUFFLENBQUUsQ0FBRSxDQUFDO1FBRTVFLEVBQUUsQ0FBQyxxQkFBcUIsQ0FBRSwrQkFBK0IsQ0FBRSxDQUFDLGFBQWEsQ0FBRSxZQUFZLEVBQUUsR0FBRSxFQUFFLENBQUMsT0FBTyxDQUFFLEVBQUUsQ0FBRSxDQUFFLENBQUM7UUFFOUcsRUFBRSxDQUFDLHFCQUFxQixDQUFFLHdCQUF3QixDQUFFLENBQUMsYUFBYSxDQUFFLGFBQWEsRUFBRSxHQUFFLEVBQUU7WUFFbkYsRUFBRSxDQUFDLHFCQUFxQixDQUFFLHdCQUF3QixDQUFFLENBQUMsaUJBQWlCLENBQUMsYUFBYSxFQUFFLFFBQVEsQ0FBQyw2QkFBNkIsQ0FBRSxFQUFFLEdBQUMsc0JBQXNCLENBQUMsYUFBYSxFQUFFLEdBQUcsRUFBRSxFQUFFLENBQUUsQ0FBQyxDQUFDO1lBQ2xMLE1BQU0sT0FBTyxHQUFHLENBQUMsQ0FBQyxRQUFRLENBQUUsOEJBQThCLEdBQUcsQ0FBRSxzQkFBc0IsQ0FBQyxlQUFlLENBQUMsQ0FBQyxDQUFDLEtBQUssQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFFLEVBQUUsRUFBRSxDQUFDLHFCQUFxQixDQUFFLHdCQUF3QixDQUFFLENBQUUsQ0FBQztZQUM3SyxZQUFZLENBQUMsb0JBQW9CLENBQUUsd0JBQXdCLEVBQUUsdUJBQXVCLEdBQUUsc0JBQXNCLENBQUMsUUFBUSxHQUFDLFVBQVUsRUFBRSxPQUFPLENBQUUsQ0FBQztRQUNoSixDQUFDLENBQUMsQ0FBQztRQUVILEVBQUUsQ0FBQyxxQkFBcUIsQ0FBRSx3QkFBd0IsQ0FBRSxDQUFDLGFBQWEsQ0FBRSxZQUFZLEVBQUUsR0FBRSxFQUFFO1lBQ2xGLFlBQVksQ0FBQyxvQkFBb0IsRUFBRSxDQUFDO1FBQ3hDLENBQUMsQ0FBQyxDQUFDO1FBRUgsRUFBRSxDQUFDLHFCQUFxQixDQUFFLHdCQUF3QixDQUFFLENBQUMsYUFBYSxDQUFFLGFBQWEsRUFBRSxHQUFFLEVBQUU7WUFDbkYsWUFBWSxDQUFDLGVBQWUsQ0FBRSx3QkFBd0IsRUFBRSw4QkFBOEIsR0FBRyxDQUFFLHNCQUFzQixDQUFDLGVBQWUsQ0FBQyxDQUFDLENBQUMsS0FBSyxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUUsQ0FBRSxDQUFDO1FBQ3ZKLENBQUMsQ0FBQyxDQUFDO1FBRUgsRUFBRSxDQUFDLHFCQUFxQixDQUFFLHdCQUF3QixDQUFFLENBQUMsYUFBYSxDQUFFLFlBQVksRUFBRSxHQUFFLEVBQUU7WUFDbEYsWUFBWSxDQUFDLGVBQWUsRUFBRSxDQUFDO1FBQ25DLENBQUMsQ0FBQyxDQUFDO1FBRUgsRUFBRSxDQUFDLHFCQUFxQixDQUFFLHdCQUF3QixDQUFFLENBQUMsYUFBYSxDQUFFLFlBQVksRUFBRSxHQUFFLEVBQUU7WUFFbEYsZUFBZSxDQUFDLGlDQUFpQyxDQUFFLFVBQVUsR0FBRyxlQUFlLENBQUMsb0JBQW9CLEVBQUUsR0FBRyxXQUFXLEdBQUUsZUFBZSxDQUFDLFFBQVEsRUFBRSxHQUFFLG9CQUFvQixDQUFDLENBQUM7UUFDNUssQ0FBQyxDQUFDLENBQUM7UUFHSCxTQUFTLFNBQVM7WUFFZCxjQUFjLENBQUUsRUFBRSxDQUFFLENBQUM7UUFDekIsQ0FBQztRQUFBLENBQUM7UUFFRixNQUFNLFFBQVEsR0FBRyxnQkFBZ0IsQ0FBRSxFQUFFLEVBQUUsWUFBWSxDQUFDLGtCQUFrQixDQUFFLFNBQVMsQ0FBRSxDQUFFLENBQUM7UUFFdEYsRUFBRSxDQUFDLHFCQUFxQixDQUFFLHlCQUF5QixDQUFFLENBQUMsYUFBYSxDQUFFLFlBQVksRUFBRSxHQUFFLEVBQUU7WUFDbkYsQ0FBQyxDQUFDLGFBQWEsQ0FBQyxxQkFBcUIsRUFBRSxrQ0FBa0MsRUFBRSxPQUFPLENBQUMsQ0FBQztZQUVwRixNQUFNLFVBQVUsR0FBRyxZQUFZLENBQUMsK0JBQStCLENBQzNELGlDQUFpQyxFQUNqQyxtRUFBbUUsRUFDbkUsWUFBWSxHQUFHLFFBQVEsQ0FDMUIsQ0FBQztZQUVGLFVBQVUsQ0FBQyxJQUFJLEVBQUUsQ0FBQyxPQUFPLEdBQUcsc0JBQXNCLENBQUMsT0FBTyxDQUFDO1FBQy9ELENBQUMsQ0FBQyxDQUFDO1FBRUgsRUFBRSxDQUFDLHFCQUFxQixDQUFFLHlCQUF5QixDQUFFLENBQUMsYUFBYSxDQUFFLGFBQWEsRUFBRSxHQUFFLEVBQUU7WUFDcEYsWUFBWSxDQUFDLGVBQWUsQ0FBRSx5QkFBeUIsRUFBRSxrQ0FBa0MsQ0FBRSxDQUFDO1FBQ2xHLENBQUMsQ0FBQyxDQUFBO1FBRUYsRUFBRSxDQUFDLHFCQUFxQixDQUFFLHlCQUF5QixDQUFFLENBQUMsYUFBYSxDQUFFLFlBQVksRUFBRSxHQUFFLEVBQUU7WUFDbkYsWUFBWSxDQUFDLGVBQWUsRUFBRSxDQUFDO1FBQ25DLENBQUMsQ0FBQyxDQUFBO1FBRUYsTUFBTyxXQUFXLEdBQUcsRUFBRSxDQUFDLHFCQUFxQixDQUFFLDJCQUEyQixDQUFnQixDQUFDO1FBQzNGLFdBQVcsQ0FBQyxhQUFhLENBQUUsbUJBQW1CLEVBQUUsR0FBRSxFQUFFO1lBQ2hELFNBQVMsQ0FBRSxFQUFFLEVBQUUsc0JBQXNCLEVBQUUsRUFBRSxFQUFFLEdBQUUsRUFBRSxDQUFDLG9CQUFvQixDQUFFLEVBQUUsQ0FBRSxDQUFFLENBQUM7UUFDakYsQ0FBQyxDQUFDLENBQUM7UUFFSCxXQUFXLENBQUMsYUFBYSxDQUFFLG1CQUFtQixFQUFFLEdBQUUsRUFBRSxDQUFDLG9CQUFvQixDQUFFLEVBQUUsQ0FBRSxDQUFFLENBQUM7UUFHbEYsRUFBRSxDQUFDLHFCQUFxQixDQUFFLDBCQUEwQixDQUFFLENBQUMsZUFBZSxDQUFFLElBQUksQ0FBRSxDQUFDO1FBQy9FLEVBQUUsQ0FBQyxxQkFBcUIsQ0FBRSwwQkFBMEIsQ0FBRSxDQUFDLGFBQWEsQ0FBRSxZQUFZLEVBQUUsR0FBRSxFQUFFLENBQUMsa0JBQWtCLENBQUUsRUFBRSxDQUFFLENBQUUsQ0FBQztRQUVwSCxrQkFBa0IsQ0FBQyxxQkFBcUIsQ0FBRSxFQUFFLENBQUMscUJBQXFCLENBQUUsMkJBQTJCLENBQUUsQ0FBQyxDQUFDO0lBQ3ZHLENBQUM7SUFJRCxTQUFTLGtCQUFrQixDQUFFLEVBQVc7UUFFcEMsTUFBTSxNQUFNLEdBQUcsYUFBYSxDQUFFLEVBQUUsQ0FBRSxDQUFDLGtCQUFrQixFQUFFLENBQUM7UUFFeEQsSUFBSyxDQUFDLE1BQU0sSUFBSSxDQUFDLE1BQU0sQ0FBQyxPQUFPLEVBQy9CO1lBQ0ksT0FBTztTQUNWO1FBRUQsRUFBRSxDQUFDLHFCQUFxQixDQUFFLDBCQUEwQixDQUFFLENBQUMsUUFBUSxFQUFFLENBQUM7SUFDdEUsQ0FBQztJQUVELFNBQVMsYUFBYSxDQUFFLEVBQVc7UUFFL0IsT0FBTyxFQUFFLENBQUMscUJBQXFCLENBQUUsOEJBQThCLENBQWdCLENBQUM7SUFDcEYsQ0FBQztJQUVELFNBQVMsY0FBYyxDQUFFLEVBQVUsRUFBRSxPQUFjO1FBRS9DLEVBQUUsQ0FBQyxpQkFBaUIsQ0FBRSxpQkFBaUIsRUFBRSxDQUFDLENBQUMsUUFBUSxDQUFFLG1DQUFtQyxHQUFHLE9BQU8sQ0FBRSxDQUFDLENBQUM7UUFDcEcsRUFBRSxDQUFDLHFCQUFxQixDQUFFLDJCQUEyQixDQUFhLENBQUMsUUFBUSxDQUFFLGdFQUFnRSxHQUFHLE9BQU8sR0FBRyxNQUFNLENBQUUsQ0FBQztJQUN6SyxDQUFDO0lBRUQsU0FBUyxlQUFlLENBQUUsRUFBVztRQUVqQyxpQkFBaUIsQ0FBRSxFQUFFLENBQUUsQ0FBQztRQUN4QixzQkFBc0IsQ0FBRSxFQUFFLENBQUUsQ0FBQztJQUNqQyxDQUFDO0lBR0QsU0FBUyxpQkFBaUIsQ0FBRSxFQUFXO1FBRW5DLE1BQU0sV0FBVyxHQUFHLElBQUksQ0FBQyxHQUFHLENBQUUsQ0FBQyxFQUFFLEdBQUcsS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLGlCQUFpQixDQUFDLEdBQUcsQ0FBRSxDQUFDLENBQUMsRUFBRSxDQUFDLENBQUMsQ0FBQyxXQUFXLElBQUksQ0FBQyxDQUFFLENBQUUsQ0FBQztRQUNuRyxNQUFNLFFBQVEsR0FBRyxFQUFFLENBQUMscUJBQXFCLENBQUUsNEJBQTRCLENBQUUsQ0FBQztRQUUxRSxRQUFRLENBQUMsb0JBQW9CLENBQUUsVUFBVSxFQUFFLFdBQVcsQ0FBRSxDQUFDO1FBQ3pELFFBQVEsQ0FBQyxPQUFPLEdBQUcsV0FBVyxHQUFHLENBQUMsQ0FBQztJQUN2QyxDQUFDO0lBRUQsU0FBUyxpQkFBaUIsQ0FBRSxFQUFVO1FBRWxDLE1BQU0sS0FBSyxHQUF1Qix1QkFBdUIsQ0FBQztRQUMxRCxNQUFNLFFBQVEsR0FBWSxFQUFFLENBQUMscUJBQXFCLENBQUUsNkJBQTZCLENBQUUsQ0FBQztRQUlwRixNQUFNLElBQUksR0FBRyxTQUFTLENBQUM7UUFDdkIsTUFBTSxJQUFJLEdBQUcsU0FBUyxDQUFDO1FBQ3ZCLE1BQU0sTUFBTSxHQUFHLElBQUksQ0FBQyxNQUFNLEVBQUUsQ0FBQztRQUM3QixNQUFNLE1BQU0sR0FBRyxJQUFJLENBQUMsTUFBTSxFQUFFLENBQUM7UUFFN0IsS0FBSyxDQUFDLE9BQU8sQ0FBRSxDQUFFLElBQUksRUFBRSxDQUFDLEVBQUcsRUFBRTtZQUN6QixNQUFNLE9BQU8sR0FBRyxDQUFDLENBQUMsV0FBVyxDQUFFLFFBQVEsRUFBRSxRQUFRLEVBQUUsRUFBRSxDQUFFLENBQUM7WUFDeEQsT0FBTyxDQUFDLGtCQUFrQixDQUFFLGlCQUFpQixDQUFDLENBQUM7WUFDL0MsTUFBTSxNQUFNLEdBQUcsb0NBQW9DLEdBQUcsSUFBSSxDQUFDLElBQUksR0FBRyxNQUFNLENBQUM7WUFDeEUsT0FBTyxDQUFDLHFCQUFxQixDQUFFLGNBQWMsQ0FBYyxDQUFDLFFBQVEsQ0FBRSxNQUFNLENBQUUsQ0FBQztZQUNoRixPQUFPLENBQUMscUJBQXFCLENBQUUsbUJBQW1CLENBQUUsQ0FBQyxLQUFLLENBQUMsZUFBZSxHQUFHLFFBQVEsR0FBRyxNQUFNLEdBQUcsS0FBSyxDQUFDO1lBQ3ZHLE9BQU8sQ0FBQyxpQkFBaUIsQ0FBRSxNQUFNLEVBQUUsQ0FBQyxDQUFDLFFBQVEsQ0FBRSxlQUFlLEdBQUcsSUFBSSxDQUFDLE1BQU0sQ0FBRSxDQUFDLENBQUM7WUFFaEYsTUFBTSxDQUFDLEdBQUcsSUFBSSxDQUFDLEtBQUssQ0FBRSxDQUFFLENBQUUsTUFBTSxHQUFHLENBQUMsR0FBRyxJQUFJLENBQUUsR0FBRyxDQUFDLENBQUUsR0FBRyxHQUFHLENBQUUsQ0FBQztZQUM1RCxNQUFNLENBQUMsR0FBRyxJQUFJLENBQUMsS0FBSyxDQUFFLENBQUUsQ0FBRSxNQUFNLEdBQUcsQ0FBQyxHQUFHLElBQUksQ0FBRSxHQUFHLENBQUMsQ0FBRSxHQUFHLEdBQUcsQ0FBRSxDQUFDO1lBQzVELE9BQU8sQ0FBQyxLQUFLLENBQUMsZUFBZSxHQUFHLFlBQVksRUFBRSxDQUFDO1lBQy9DLE9BQU8sQ0FBQyxLQUFLLENBQUMsa0JBQWtCLEdBQUcsQ0FBQyxHQUFHLElBQUksR0FBRyxDQUFDLEdBQUcsR0FBRyxDQUFDO1lBRXRELE9BQU8sQ0FBQyxhQUFhLENBQUUsWUFBWSxFQUFFLEdBQUUsRUFBRTtnQkFDckMsU0FBUyxDQUFFLEVBQUUsRUFBRSxJQUFJLENBQUUsQ0FBQztnQkFDdEIsQ0FBQyxDQUFDLGFBQWEsQ0FBRSxxQkFBcUIsRUFBRSx3Q0FBd0MsRUFBRSxPQUFPLENBQUUsQ0FBQztZQUNoRyxDQUFDLENBQUMsQ0FBQztRQUNQLENBQUMsQ0FBQyxDQUFDO0lBQ1AsQ0FBQztJQUdELFNBQVMsYUFBYTtRQUVsQixNQUFNLFVBQVUsR0FBcUIsdUJBQXVCLENBQUMsS0FBSyxDQUFFLENBQUMsRUFBRSxtQkFBbUIsQ0FBRSxDQUFDLE9BQU8sQ0FBRSxJQUFJLENBQUMsRUFBRSxDQUFDO1lBQzFHLEVBQUUsTUFBTSxFQUFFLElBQUksQ0FBQyxNQUFNLEVBQUUsVUFBVSxFQUFFLEVBQUUsRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFO1lBQ3hELEdBQUcsSUFBSSxDQUFDLE9BQU8sQ0FBQyxHQUFHLENBQUUsTUFBTSxDQUFDLEVBQUUsQ0FBQyxDQUFFLEVBQUUsTUFBTSxFQUFFLElBQUksQ0FBQyxNQUFNLEVBQUUsVUFBVSxFQUFFLE1BQU0sQ0FBQyxJQUFJLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxDQUFFLENBQUU7U0FDekcsQ0FBQyxDQUFDO1FBRUgsTUFBTSxjQUFjLEdBQXFCLGdCQUFnQixDQUFDLG1CQUFtQixFQUFFO1lBQzNFLENBQUMsQ0FBQyx1QkFBdUIsQ0FBQyxPQUFPLENBQUUsSUFBSSxDQUFDLEVBQUUsQ0FDdEMsSUFBSSxDQUFDLFNBQVMsQ0FBQyxHQUFHLENBQUUsTUFBTSxDQUFDLEVBQUUsQ0FBQyxDQUFFLEVBQUUsTUFBTSxFQUFFLElBQUksQ0FBQyxNQUFNLEVBQUUsVUFBVSxFQUFFLE1BQU0sQ0FBQyxJQUFJLEVBQUUsUUFBUSxFQUFFLElBQUksRUFBRSxDQUFFLENBQUUsQ0FBRTtZQUMxRyxDQUFDLENBQUMsRUFBRSxDQUFDO1FBRVQsTUFBTSxVQUFVLEdBQUcsZ0JBQWdCLENBQUMsT0FBTyxDQUFFLGNBQWMsQ0FBRSxDQUFDLEtBQUssQ0FBRSxDQUFDLEVBQUUsdUJBQXVCLENBQUUsQ0FBQztRQUNsRyxNQUFNLE1BQU0sR0FBRyxnQkFBZ0IsQ0FBQyxPQUFPLENBQUUsVUFBVSxDQUFFLENBQUMsS0FBSyxDQUFFLENBQUMsRUFBRSxtQkFBbUIsR0FBRyxVQUFVLENBQUMsTUFBTSxDQUFFLENBQUM7UUFFMUcsT0FBTyxnQkFBZ0IsQ0FBQyxPQUFPLENBQUUsQ0FBRSxHQUFHLFVBQVUsRUFBRSxHQUFHLE1BQU0sQ0FBRSxDQUFFLENBQUM7SUFDcEUsQ0FBQztJQUdELFNBQVMsb0JBQW9CLENBQUUsRUFBVyxFQUFFLElBQW9CO1FBRTVELE9BQU8sS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLGlCQUFpQjthQUMvQixNQUFNLENBQUUsQ0FBQyxDQUFDLEVBQUUsQ0FDVCxDQUFDLENBQUMsTUFBTSxLQUFLLElBQUksQ0FBQyxNQUFNLElBQUksQ0FBQyxDQUFDLFFBQVEsS0FBSyxJQUFJLENBQUMsUUFBUTtZQUN4RCxDQUFFLElBQUksQ0FBQyxVQUFVLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxVQUFVLEtBQUssSUFBSSxDQUFDLFVBQVUsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsUUFBUSxDQUFFLENBQUU7YUFDekUsSUFBSSxDQUFFLENBQUUsQ0FBQyxFQUFFLENBQUMsRUFBRyxFQUFFLENBQUMsQ0FBQyxDQUFDLE1BQU0sR0FBRyxDQUFDLENBQUMsTUFBTSxDQUFFLENBQUM7SUFDakQsQ0FBQztJQUVELFNBQVMsc0JBQXNCLENBQUUsRUFBVztRQUV4QyxNQUFNLFVBQVUsR0FBRyxFQUFFLENBQUMscUJBQXFCLENBQUUsa0NBQWtDLENBQUUsQ0FBQztRQUVsRixLQUFLLENBQUUsRUFBRSxDQUFFLENBQUMsY0FBYyxDQUFDLE9BQU8sQ0FBRSxDQUFFLElBQUksRUFBRSxLQUFLLEVBQUcsRUFBRTtZQUNsRCxNQUFNLE1BQU0sR0FBRyxpQkFBaUIsQ0FBRSxVQUFVLEVBQUUsbUJBQW1CLEdBQUcsS0FBSyxFQUFFLG1DQUFtQyxDQUFFLENBQUM7WUFFakgsTUFBTSxDQUFDLE9BQU8sR0FBRyxLQUFLLENBQUM7WUFDdkIsTUFBTSxTQUFTLEdBQUcsb0JBQW9CLENBQUUsRUFBRSxFQUFFLElBQUksQ0FBRSxDQUFDO1lBRW5ELEtBQU0sSUFBSSxDQUFDLEdBQUcsQ0FBQyxFQUFFLENBQUMsR0FBRyxTQUFTLENBQUMsTUFBTSxFQUFFLENBQUMsRUFBRSxFQUMxQztnQkFDSSxNQUFNLE1BQU0sR0FBRyxnQkFBZ0IsQ0FBRSxNQUFNLEVBQUUsbUJBQW1CLEdBQUcsS0FBSyxHQUFHLEdBQUcsR0FBRyxDQUFDLEVBQUUsb0JBQW9CLEVBQUUsSUFBSSxDQUFDLEVBQUUsQ0FBQyxJQUFJLENBQUMsUUFBUSxDQUFFLFVBQVUsQ0FBRSxDQUFFLENBQUM7Z0JBQzVJLFdBQVcsQ0FBRSxFQUFFLEVBQUUsTUFBTSxFQUFFLFNBQVMsRUFBRSxDQUFDLENBQUUsQ0FBQzthQUMzQztRQUNMLENBQUMsQ0FBQyxDQUFDO1FBRUgsc0JBQXNCLENBQUUsRUFBRSxDQUFFLENBQUM7SUFDakMsQ0FBQztJQUdELFNBQVMsc0JBQXNCLENBQUUsRUFBVztRQUV4QyxNQUFNLFVBQVUsR0FBRyxFQUFFLENBQUMscUJBQXFCLENBQUUsa0NBQWtDLENBQWdCLENBQUM7UUFHaEcsTUFBTSxPQUFPLEdBQUcsVUFBVSxDQUFDLGFBQWEsRUFBRSxJQUFJLFVBQVUsQ0FBQyxRQUFRLENBQUUsQ0FBQyxDQUFFLENBQUM7UUFFdkUsS0FBTSxNQUFNLE1BQU0sSUFBSSxVQUFVLENBQUMsUUFBUSxFQUFFLEVBQzNDO1lBQ0ksTUFBTSxDQUFDLGVBQWUsR0FBRyxNQUFNLEtBQUssT0FBTyxDQUFDO1NBQy9DO0lBQ0wsQ0FBQztJQUVELFNBQVMsaUJBQWlCLENBQUUsUUFBaUIsRUFBRSxFQUFVLEVBQUUsR0FBVztRQUVsRSxPQUFPLFFBQVEsQ0FBQyxxQkFBcUIsQ0FBRSxFQUFFLENBQUU7ZUFDcEMsQ0FBQyxDQUFDLFdBQVcsQ0FBRSxPQUFPLEVBQUUsUUFBUSxFQUFFLEVBQUUsRUFBRSxFQUFFLEtBQUssRUFBRSxHQUFHLEVBQUUsQ0FBRSxDQUFDO0lBQ2xFLENBQUM7SUFHRCxTQUFTLGdCQUFnQixDQUFFLFFBQWlCLEVBQUUsRUFBVSxFQUFFLE9BQWUsRUFBRSxRQUFvQztRQUUzRyxJQUFJLE1BQU0sR0FBRyxRQUFRLENBQUMscUJBQXFCLENBQUUsRUFBRSxDQUFFLENBQUM7UUFFbEQsSUFBSyxDQUFDLE1BQU0sRUFDWjtZQUNJLE1BQU0sR0FBRyxDQUFDLENBQUMsV0FBVyxDQUFFLE9BQU8sRUFBRSxRQUFRLEVBQUUsRUFBRSxDQUFFLENBQUM7WUFDaEQsb0JBQW9CLENBQUUsTUFBTSxFQUFFLE9BQU8sQ0FBRSxDQUFDO1lBQ3hDLFFBQVEsRUFBRSxDQUFFLE1BQU0sQ0FBRSxDQUFDO1NBQ3hCO1FBRUQsT0FBTyxNQUFNLENBQUM7SUFDbEIsQ0FBQztJQUVELFNBQVMsWUFBWTtRQUVqQixPQUFPLG1FQUFtRSxHQUFHLHNCQUFzQixDQUFDLE9BQU8sR0FBRyxTQUFTLENBQUM7SUFDNUgsQ0FBQztJQUdELFNBQVMsb0JBQW9CLENBQUUsTUFBZSxFQUFFLFNBQWlCO1FBRTdELE1BQU0sQ0FBQyxrQkFBa0IsQ0FBRSxTQUFTLENBQUUsQ0FBQztRQUN2QyxNQUFNLE9BQU8sR0FBRyxNQUFNLENBQUMscUJBQXFCLENBQUUsK0JBQStCLENBQUUsQ0FBQztRQUNoRixPQUFPLENBQUMsS0FBSyxDQUFDLGVBQWUsR0FBRyxZQUFZLEVBQUUsQ0FBQztRQUMvQyxPQUFPLENBQUMsS0FBSyxDQUFDLGNBQWMsR0FBRyxNQUFNLENBQUM7SUFDMUMsQ0FBQztJQUtELFNBQVMsY0FBYyxDQUFFLEVBQVcsRUFBRSxNQUFjO1FBRWhELEVBQUUsQ0FBQyxpQkFBaUIsQ0FBRSxXQUFXLEVBQUUsTUFBTSxDQUFFLENBQUM7UUFDNUMsT0FBTyxDQUFDLENBQUMsUUFBUSxDQUFFLDRCQUE0QixFQUFFLEVBQUUsQ0FBRSxDQUFDO0lBQzFELENBQUM7SUFLRCxTQUFTLFNBQVMsQ0FBRSxFQUFXLEVBQUUsSUFBc0I7UUFFbkQsS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLFVBQVUsR0FBRyxJQUFJLENBQUM7UUFFOUIsRUFBRSxDQUFDLHFCQUFxQixDQUFFLFNBQVMsQ0FBRSxDQUFDLGlCQUFpQixDQUFFLFlBQVksRUFBRSxjQUFjLENBQUUsRUFBRSxFQUFFLENBQUMsQ0FBQyxRQUFRLENBQUUsZUFBZSxHQUFHLElBQUksQ0FBQyxNQUFNLENBQUUsQ0FBRSxDQUFFLENBQUM7UUFFM0ksZ0JBQWdCLENBQUUsRUFBRSxFQUFFLFlBQVksQ0FBRSxDQUFDO1FBQ3JDLGNBQWMsQ0FBRSxFQUFFLEVBQUUsU0FBUyxDQUFFLENBQUM7SUFDcEMsQ0FBQztJQUdELFNBQVMsaUJBQWlCLENBQUUsT0FBMEIsRUFBRSxZQUFvQjtRQUV4RSxPQUFPLFlBQVksQ0FBQyxDQUFDLENBQUMsT0FBTyxDQUFDLFVBQVUsS0FBSyxZQUFZLENBQUMsQ0FBQyxDQUFDLENBQUMsT0FBTyxDQUFDLFFBQVEsQ0FBQztJQUNsRixDQUFDO0lBSUQsU0FBUyxlQUFlLENBQUUsSUFBc0IsRUFBRSxTQUE4QjtRQUU1RSxNQUFNLFFBQVEsR0FBRztZQUNiLEVBQUUsSUFBSSxFQUFFLEVBQUUsRUFBRSxLQUFLLEVBQUUsQ0FBQyxDQUFDLFFBQVEsQ0FBRSxlQUFlLEdBQUcsSUFBSSxDQUFDLE1BQU0sQ0FBRSxFQUFFO1lBQ2hFLEdBQUcsSUFBSSxDQUFDLE9BQU8sQ0FBQyxHQUFHLENBQUUsTUFBTSxDQUFDLEVBQUUsQ0FBQyxDQUFFLEVBQUUsSUFBSSxFQUFFLE1BQU0sQ0FBQyxJQUFJLEVBQUUsS0FBSyxFQUFFLE1BQU0sQ0FBQyxJQUFJLEVBQUUsQ0FBRSxDQUFFO1NBQ2pGLENBQUM7UUFFRixNQUFNLEtBQUssR0FBRyxrQkFBa0IsQ0FBQyxHQUFHLENBQUUsT0FBTyxDQUFDLEVBQUUsQ0FBQyxDQUFFO1lBQy9DLElBQUksRUFBRSwwQ0FBMEMsR0FBRyxPQUFPLEdBQUcsTUFBTTtZQUNuRSxLQUFLLEVBQUUsQ0FBQyxDQUFDLFFBQVEsQ0FBRSwyQkFBMkIsR0FBRyxPQUFPLENBQUU7WUFDMUQsU0FBUyxFQUFFLFFBQVEsQ0FBQyxHQUFHLENBQUUsR0FBRyxDQUFDLEVBQUUsQ0FDM0IsU0FBUyxDQUFDLElBQUksQ0FBRSxDQUFDLENBQUMsRUFBRSxDQUFDLENBQUMsQ0FBQyxNQUFNLEtBQUssT0FBTyxJQUFJLGlCQUFpQixDQUFFLENBQUMsRUFBRSxHQUFHLENBQUMsSUFBSSxDQUFFLENBQUUsQ0FBRTtTQUN4RixDQUFFLENBQUUsQ0FBQztRQUVOLE9BQU8sRUFBRSxRQUFRLEVBQUUsS0FBSyxFQUFFLENBQUM7SUFDL0IsQ0FBQztJQUdELFNBQVMsY0FBYyxDQUFFLEVBQVc7UUFFaEMsTUFBTSxNQUFNLEdBQUcsRUFBRSxDQUFDLHFCQUFxQixDQUFFLDBCQUEwQixDQUFFLENBQUM7UUFDdEUsTUFBTSxDQUFDLHVCQUF1QixFQUFFLENBQUM7UUFDakMsZ0JBQWdCLEdBQUcsRUFBRSxDQUFDO1FBQ3RCLGdCQUFnQixHQUFHLEVBQUUsQ0FBQztRQUV0QixNQUFNLElBQUksR0FBRyxLQUFLLENBQUUsRUFBRSxDQUFFLENBQUMsVUFBVSxDQUFDO1FBQ3BDLElBQUssQ0FBQyxJQUFJLEVBQ1Y7WUFDSSxPQUFPO1NBQ1Y7UUFHRCxNQUFNLEVBQUUsUUFBUSxFQUFFLEtBQUssRUFBRSxHQUFHLGVBQWUsQ0FBRSxJQUFJLEVBQUUsS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLGlCQUFpQixDQUFDLE1BQU0sQ0FBRSxDQUFDLENBQUMsRUFBRSxDQUFDLENBQUMsQ0FBQyxDQUFDLEtBQUssSUFBSSxDQUFDLENBQUMsQ0FBQyxRQUFRLElBQUksQ0FBQyxDQUFDLE1BQU0sS0FBSyxJQUFJLENBQUMsTUFBTSxDQUFFLENBQUUsQ0FBQztRQUd0SixNQUFNLFVBQVUsR0FBRyxXQUFXLENBQUUsTUFBTSxDQUFFLENBQUM7UUFDekMsY0FBYyxDQUFFLFVBQVUsRUFBRSxNQUFNLENBQUUsQ0FBQztRQUNyQyxRQUFRLENBQUMsT0FBTyxDQUFFLEdBQUcsQ0FBQyxFQUFFLENBQUMsYUFBYSxDQUFFLFVBQVUsRUFBRSxHQUFHLENBQUMsS0FBSyxDQUFFLENBQUUsQ0FBQztRQUNsRSxjQUFjLENBQUUsVUFBVSxFQUFFLEtBQUssQ0FBRSxDQUFDO1FBRXBDLE1BQU0sWUFBWSxHQUF1QixRQUFRLENBQUMsR0FBRyxDQUFFLEdBQUcsRUFBRSxDQUFDLEVBQUUsQ0FBRSxDQUFDO1FBQ2xFLEtBQU0sTUFBTSxHQUFHLElBQUksS0FBSyxFQUN4QjtZQUNJLE1BQU0sS0FBSyxHQUFHLFdBQVcsQ0FBRSxNQUFNLENBQUUsQ0FBQztZQUNwQyxlQUFlLENBQUUsS0FBSyxFQUFFLEdBQUcsQ0FBQyxJQUFJLEVBQUUsR0FBRyxDQUFDLEtBQUssQ0FBRSxDQUFDO1lBRTlDLE1BQU0sU0FBUyxHQUFxQixFQUFFLENBQUM7WUFDdkMsR0FBRyxDQUFDLFNBQVMsQ0FBQyxPQUFPLENBQUUsQ0FBRSxPQUFPLEVBQUUsSUFBSSxFQUFHLEVBQUU7Z0JBQ3ZDLElBQUssQ0FBQyxPQUFPLEVBQ2I7b0JBQ0ksQ0FBQyxDQUFDLFdBQVcsQ0FBRSxPQUFPLEVBQUUsS0FBSyxFQUFFLEVBQUUsRUFBRSxFQUFFLEtBQUssRUFBRSxxQ0FBcUMsRUFBRSxDQUFFLENBQUM7b0JBQ3RGLE9BQU87aUJBQ1Y7Z0JBRUQsTUFBTSxJQUFJLEdBQUcsRUFBRSxNQUFNLEVBQUUsWUFBWSxDQUFFLEVBQUUsRUFBRSxLQUFLLEVBQUUsT0FBTyxDQUFFLEVBQUUsT0FBTyxFQUFFLENBQUM7Z0JBQ3JFLGdCQUFnQixDQUFDLElBQUksQ0FBRSxJQUFJLENBQUUsQ0FBQztnQkFDOUIsU0FBUyxDQUFDLElBQUksQ0FBRSxJQUFJLENBQUUsQ0FBQztnQkFDdkIsWUFBWSxDQUFFLElBQUksQ0FBRSxDQUFDLElBQUksQ0FBRSxJQUFJLENBQUUsQ0FBQztZQUN0QyxDQUFDLENBQUMsQ0FBQztZQUVILFdBQVcsQ0FBRSxLQUFLLEVBQUUsS0FBSyxFQUFFLFNBQVMsQ0FBRSxDQUFDO1NBQzFDO1FBRUQsTUFBTSxRQUFRLEdBQUcsV0FBVyxDQUFFLE1BQU0sQ0FBRSxDQUFDO1FBQ3ZDLGNBQWMsQ0FBRSxRQUFRLEVBQUUsTUFBTSxDQUFFLENBQUM7UUFDbkMsWUFBWSxDQUFDLE9BQU8sQ0FBRSxNQUFNLENBQUMsRUFBRSxDQUFDLFdBQVcsQ0FBRSxRQUFRLEVBQUUsUUFBUSxFQUFFLE1BQU0sQ0FBRSxDQUFFLENBQUM7UUFDNUUsY0FBYyxDQUFFLFFBQVEsRUFBRSxLQUFLLENBQUUsQ0FBQztJQUN0QyxDQUFDO0lBRUQsU0FBUyxXQUFXLENBQUUsTUFBZTtRQUVqQyxPQUFPLENBQUMsQ0FBQyxXQUFXLENBQUUsT0FBTyxFQUFFLE1BQU0sRUFBRSxFQUFFLEVBQUUsRUFBRSxLQUFLLEVBQUUsbUNBQW1DLEVBQUUsQ0FBRSxDQUFDO0lBQ2hHLENBQUM7SUFFRCxTQUFTLGNBQWMsQ0FBRSxLQUFjLEVBQUUsTUFBYztRQUVuRCxDQUFDLENBQUMsV0FBVyxDQUFFLE9BQU8sRUFBRSxLQUFLLEVBQUUsRUFBRSxFQUFFLEVBQUUsS0FBSyxFQUFFLGlDQUFpQyxHQUFHLE1BQU0sRUFBRSxDQUFFLENBQUM7SUFDL0YsQ0FBQztJQUVELFNBQVMsYUFBYSxDQUFFLEtBQWMsRUFBRSxNQUFjO1FBRWxELE1BQU0sT0FBTyxHQUFHLENBQUMsQ0FBQyxXQUFXLENBQUUsT0FBTyxFQUFFLEtBQUssRUFBRSxFQUFFLEVBQUUsRUFBRSxLQUFLLEVBQUUsOENBQThDLEVBQUUsQ0FBYSxDQUFDO1FBQzFILE9BQU8sQ0FBQyxJQUFJLEdBQUcsTUFBTSxDQUFDO0lBQzFCLENBQUM7SUFFRCxTQUFTLGVBQWUsQ0FBRSxLQUFjLEVBQUUsTUFBYyxFQUFFLE9BQWU7UUFFckUsTUFBTSxNQUFNLEdBQUcsQ0FBQyxDQUFDLFdBQVcsQ0FBRSxPQUFPLEVBQUUsS0FBSyxFQUFFLEVBQUUsRUFBRSxFQUFFLEtBQUssRUFBRSxrQ0FBa0MsRUFBRSxDQUFFLENBQUM7UUFDbEcsTUFBTSxNQUFNLEdBQUcsQ0FBQyxDQUFDLFdBQVcsQ0FBRSxPQUFPLEVBQUUsTUFBTSxFQUFFLEVBQUUsRUFBRSxFQUFFLEdBQUcsRUFBRSxNQUFNLEVBQUUsYUFBYSxFQUFFLElBQUksRUFBRSxZQUFZLEVBQUUsSUFBSSxFQUFFLENBQUUsQ0FBQztRQUM5RyxNQUFNLENBQUMsYUFBYSxDQUFFLGFBQWEsRUFBRSxHQUFHLEVBQUUsQ0FBQyxZQUFZLENBQUMsc0JBQXNCLENBQUUsTUFBTSxFQUFFLE9BQU8sQ0FBRSxDQUFFLENBQUM7UUFDcEcsTUFBTSxDQUFDLGFBQWEsQ0FBRSxZQUFZLEVBQUUsR0FBRyxFQUFFLENBQUMsWUFBWSxDQUFDLGVBQWUsRUFBRSxDQUFFLENBQUM7SUFDL0UsQ0FBQztJQUVELFNBQVMsWUFBWSxDQUFFLEVBQVcsRUFBRSxLQUFjLEVBQUUsT0FBMEI7UUFFMUUsTUFBTSxNQUFNLEdBQUcsQ0FBQyxDQUFDLFdBQVcsQ0FBRSxPQUFPLEVBQUUsS0FBSyxFQUFFLEVBQUUsQ0FBRSxDQUFDO1FBQ25ELG9CQUFvQixDQUFFLE1BQU0sRUFBRSxvQkFBb0IsQ0FBRSxDQUFDO1FBQ3JELE1BQU0sQ0FBQyxRQUFRLENBQUUsTUFBTSxDQUFFLENBQUM7UUFDMUIsV0FBVyxDQUFFLEVBQUUsRUFBRSxNQUFNLEVBQUUsQ0FBRSxPQUFPLENBQUUsRUFBRSxDQUFDLENBQUUsQ0FBQztRQUMxQyxPQUFPLE1BQU0sQ0FBQztJQUNsQixDQUFDO0lBR0QsU0FBUyxXQUFXLENBQUUsS0FBYyxFQUFFLE1BQXdCLEVBQUUsTUFBd0I7UUFFcEYsTUFBTSxNQUFNLEdBQUcsQ0FBQyxDQUFDLFdBQVcsQ0FBRSxPQUFPLEVBQUUsS0FBSyxFQUFFLEVBQUUsRUFBRSxFQUFFLEtBQUssRUFBRSxtQ0FBbUMsR0FBRyxNQUFNLEVBQUUsQ0FBRSxDQUFDO1FBQzVHLE1BQU0sS0FBSyxHQUFHLENBQUMsQ0FBQyxXQUFXLENBQUUsUUFBUSxFQUFFLE1BQU0sRUFBRSwwQkFBMEIsR0FBRyxnQkFBZ0IsQ0FBQyxNQUFNLEVBQUUsRUFBRSxLQUFLLEVBQUUsNkJBQTZCLEVBQUUsQ0FBRSxDQUFDO1FBQ2hKLENBQUMsQ0FBQyxXQUFXLENBQUUsT0FBTyxFQUFFLEtBQUssRUFBRSxFQUFFLEVBQUUsRUFBRSxHQUFHLEVBQUUsMENBQTBDLEVBQUUsYUFBYSxFQUFFLElBQUksRUFBRSxZQUFZLEVBQUUsSUFBSSxFQUFFLE9BQU8sRUFBRSxPQUFPLEVBQUUsQ0FBRSxDQUFDO1FBRXBKLE1BQU0sSUFBSSxHQUFtQixFQUFFLEtBQUssRUFBRSxNQUFNLEVBQUUsQ0FBQztRQUMvQyxnQkFBZ0IsQ0FBQyxJQUFJLENBQUUsSUFBSSxDQUFFLENBQUM7UUFFOUIsS0FBSyxDQUFDLGFBQWEsQ0FBRSxZQUFZLEVBQUUsR0FBRyxFQUFFLENBQUMsa0JBQWtCLENBQUUsSUFBSSxDQUFFLENBQUUsQ0FBQztRQUN0RSxLQUFLLENBQUMsYUFBYSxDQUFFLGFBQWEsRUFBRSxHQUFHLEVBQUU7WUFDckMsTUFBTSxDQUFDLE9BQU8sQ0FBRSxJQUFJLENBQUMsRUFBRSxDQUFDLElBQUksQ0FBQyxNQUFNLENBQUMsUUFBUSxDQUFFLFlBQVksQ0FBRSxDQUFFLENBQUM7WUFDL0QsbUJBQW1CLENBQUUsSUFBSSxDQUFFLENBQUM7UUFDaEMsQ0FBQyxDQUFFLENBQUM7UUFDSixLQUFLLENBQUMsYUFBYSxDQUFFLFlBQVksRUFBRSxHQUFHLEVBQUU7WUFDcEMsTUFBTSxDQUFDLE9BQU8sQ0FBRSxJQUFJLENBQUMsRUFBRSxDQUFDLElBQUksQ0FBQyxNQUFNLENBQUMsV0FBVyxDQUFFLFlBQVksQ0FBRSxDQUFFLENBQUM7WUFDbEUsWUFBWSxDQUFDLG9CQUFvQixFQUFFLENBQUM7UUFDeEMsQ0FBQyxDQUFFLENBQUM7UUFFSixlQUFlLENBQUUsSUFBSSxDQUFFLENBQUM7SUFDNUIsQ0FBQztJQUVELFNBQVMsY0FBYyxDQUFFLElBQW9CO1FBRXpDLE9BQU8sSUFBSSxDQUFDLE1BQU0sQ0FBQyxNQUFNLENBQUUsQ0FBRSxJQUFJLEVBQUUsSUFBSSxFQUFHLEVBQUUsQ0FBQyxJQUFJLEdBQUcsZUFBZSxDQUFFLElBQUksQ0FBQyxPQUFPLENBQUUsRUFBRSxDQUFDLENBQUUsQ0FBQztJQUM3RixDQUFDO0lBR0QsU0FBUyxtQkFBbUIsQ0FBRSxJQUFvQjtRQUU5QyxNQUFNLE1BQU0sR0FBRyxjQUFjLENBQUUsSUFBSSxDQUFFLENBQUM7UUFDdEMsTUFBTSxXQUFXLEdBQUcsTUFBTSxHQUFHLENBQUMsQ0FBQyxDQUFDLENBQUMsUUFBUSxDQUFDLDZCQUE2QixDQUFFLEVBQUUsR0FBRyxzQkFBc0IsQ0FBQyxhQUFhLEVBQUUsTUFBTSxFQUFFLEVBQUUsQ0FBRSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUM7UUFDdEksSUFBSSxNQUFNLEdBQUcsQ0FBQyxDQUFDLFFBQVEsQ0FBRSwrQkFBK0IsRUFBRSxJQUFJLENBQUMsS0FBSyxDQUFFLENBQUM7UUFFdkUsTUFBTSxPQUFPLEdBQUcsSUFBSSxDQUFDLE1BQU0sQ0FBQyxNQUFNLENBQUUsSUFBSSxDQUFDLEVBQUUsQ0FBQyxZQUFZLENBQUMsSUFBSSxDQUFDLGVBQWUsQ0FBRSxJQUFJLENBQUMsT0FBTyxDQUFDLE1BQU0sQ0FBRSxHQUFHLENBQUMsQ0FBRSxDQUFDLE1BQU0sQ0FBQztRQUNsSCxJQUFLLE9BQU8sR0FBRyxDQUFDLEVBQ2hCO1lBQ0ksSUFBSSxDQUFDLEtBQUssQ0FBQyxvQkFBb0IsQ0FBRSxTQUFTLEVBQUUsT0FBTyxDQUFFLENBQUM7WUFDdEQsTUFBTSxJQUFJLE1BQU0sR0FBRyxDQUFDLENBQUMsUUFBUSxDQUFFLCtCQUErQixFQUFFLElBQUksQ0FBQyxLQUFLLENBQUUsQ0FBQztTQUNoRjtRQUVELFlBQVksQ0FBQywwQkFBMEIsQ0FBRSxJQUFJLENBQUMsS0FBSyxDQUFDLEVBQUUsRUFBRSxXQUFXLEVBQUUsTUFBTSxFQUFFLDhCQUE4QixDQUFFLENBQUM7SUFDbEgsQ0FBQztJQUVELFNBQVMsZUFBZSxDQUFFLElBQW9CO1FBRTFDLElBQUksQ0FBQyxLQUFLLENBQUMsb0JBQW9CLENBQUUsT0FBTyxFQUFFLElBQUksQ0FBQyxNQUFNLENBQUMsTUFBTSxDQUFFLENBQUM7UUFDL0QsSUFBSSxDQUFDLEtBQUssQ0FBQyxvQkFBb0IsQ0FBRSxPQUFPLEVBQUUsY0FBYyxDQUFFLElBQUksQ0FBRSxDQUFFLENBQUM7UUFDbkUsSUFBSSxDQUFDLEtBQUssQ0FBQyxXQUFXLENBQUUsT0FBTyxFQUFFLElBQUksQ0FBQyxNQUFNLENBQUMsTUFBTSxLQUFLLENBQUMsQ0FBRSxDQUFDO1FBQzVELElBQUksQ0FBQyxLQUFLLENBQUMsT0FBTyxHQUFHLElBQUksQ0FBQyxNQUFNLENBQUMsTUFBTSxHQUFHLENBQUMsQ0FBQztJQUNoRCxDQUFDO0lBR0QsU0FBUyxrQkFBa0IsQ0FBRSxJQUFvQjtRQUU3QyxJQUFLLElBQUksQ0FBQyxNQUFNLENBQUMsTUFBTSxLQUFLLENBQUMsRUFDN0I7WUFDSSxPQUFPO1NBQ1Y7UUFFRCxNQUFNLE1BQU0sR0FBRyxZQUFZLENBQUMsSUFBSSxDQUFDLFFBQVEsQ0FBRSxJQUFJLENBQUMsTUFBTSxDQUFDLEdBQUcsQ0FBRSxJQUFJLENBQUMsRUFBRSxDQUFDLFlBQVksQ0FBRSxJQUFJLENBQUMsT0FBTyxDQUFFLENBQUUsQ0FBRSxDQUFDO1FBQ3JHLENBQUMsQ0FBQyxhQUFhLENBQUUscUJBQXFCLEVBQUUsTUFBTSxLQUFLLElBQUksQ0FBQyxNQUFNLENBQUMsTUFBTSxDQUFDLENBQUMsQ0FBQyxpQ0FBaUMsQ0FBQyxDQUFDLENBQUMsNEJBQTRCLEVBQUUsT0FBTyxDQUFFLENBQUM7UUFFcEosSUFBSyxNQUFNLEdBQUcsQ0FBQyxFQUNmO1lBRUksbUJBQW1CLENBQUUsSUFBSSxDQUFFLENBQUM7WUFDNUIsSUFBSSxDQUFDLE1BQU0sQ0FBQyxPQUFPLENBQUUsSUFBSSxDQUFDLEVBQUUsQ0FBQyxJQUFJLENBQUMsTUFBTSxDQUFDLFFBQVEsQ0FBRSxZQUFZLENBQUUsQ0FBRSxDQUFDO1lBQ3BFLENBQUMsQ0FBQyxRQUFRLENBQUUsR0FBRyxFQUFFLEdBQUcsRUFBRSxDQUFDLElBQUksQ0FBQyxNQUFNLENBQUMsT0FBTyxDQUFFLElBQUksQ0FBQyxFQUFFO2dCQUMvQyxJQUFLLElBQUksQ0FBQyxNQUFNLENBQUMsT0FBTyxFQUFFLEVBQzFCO29CQUNJLElBQUksQ0FBQyxNQUFNLENBQUMsV0FBVyxDQUFFLFlBQVksQ0FBRSxDQUFDO2lCQUMzQztZQUNMLENBQUMsQ0FBRSxDQUFFLENBQUM7U0FDVDtJQUNMLENBQUM7SUFHRCxTQUFTLGdCQUFnQixDQUFFLEVBQVc7UUFFbEMsZ0JBQWdCLENBQUMsT0FBTyxDQUFFLElBQUksQ0FBQyxFQUFFLENBQUMsV0FBVyxDQUFFLEVBQUUsRUFBRSxJQUFJLENBQUMsTUFBTSxFQUFFLENBQUUsSUFBSSxDQUFDLE9BQU8sQ0FBRSxFQUFFLENBQUMsQ0FBRSxDQUFFLENBQUM7UUFDeEYsZ0JBQWdCLENBQUMsT0FBTyxDQUFFLGVBQWUsQ0FBRSxDQUFDO0lBQ2hELENBQUM7SUFFRCxTQUFTLFFBQVE7UUFFYixPQUFPLENBQUMsQ0FBQyxRQUFRLENBQUUsUUFBUSxHQUFHLHNCQUFzQixDQUFDLFlBQVksQ0FBRSxDQUFDO0lBQ3hFLENBQUM7SUFHRCxTQUFTLGdCQUFnQixDQUFFLEVBQVc7UUFFbEMsT0FBTztZQUNILEtBQUssRUFBRSxjQUFjLENBQUUsRUFBRSxFQUFFLFFBQVEsRUFBRSxDQUFFO1lBQ3ZDLFNBQVMsRUFBRSxPQUFPO1lBQ2xCLFFBQVEsRUFBRSxLQUFLO1lBQ2YsUUFBUSxFQUFFLENBQUUsRUFBRSxFQUFHLEVBQUUsQ0FBQyxLQUFLLENBQUUsRUFBRSxDQUFFLENBQUMsaUJBQWlCO2lCQUM1QyxNQUFNLENBQUUsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxDQUFDLENBQUMsS0FBSyxDQUFFO2lCQUN0QixJQUFJLENBQUUsQ0FBRSxDQUFDLEVBQUUsQ0FBQyxFQUFHLEVBQUUsQ0FBQyxDQUFDLENBQUMsTUFBTSxHQUFHLENBQUMsQ0FBQyxNQUFNLENBQUU7U0FDL0MsQ0FBQztJQUNOLENBQUM7SUFJRCxTQUFTLG9CQUFvQixDQUFFLEVBQVc7UUFFdEMsT0FBTztZQUNILEtBQUssRUFBRSxjQUFjLENBQUUsRUFBRSxFQUFFLENBQUMsQ0FBQyxRQUFRLENBQUUsZ0NBQWdDLENBQUUsQ0FBRTtZQUMzRSxTQUFTLEVBQUUsV0FBVztZQUN0QixRQUFRLEVBQUUsS0FBSztZQUNmLFdBQVcsRUFBRSxXQUFXO1lBQ3hCLFFBQVEsRUFBRSxDQUFFLEVBQUUsRUFBRyxFQUFFLENBQUMsS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLGlCQUFpQjtpQkFDNUMsTUFBTSxDQUFFLENBQUMsQ0FBQyxFQUFFLENBQUMsQ0FBQyxDQUFDLFFBQVEsQ0FBRTtpQkFDekIsSUFBSSxDQUFFLENBQUUsQ0FBQyxFQUFFLENBQUMsRUFBRyxFQUFFLENBQUMsQ0FBQyxDQUFDLE1BQU0sR0FBRyxDQUFDLENBQUMsTUFBTSxDQUFFO1NBQy9DLENBQUM7SUFDTixDQUFDO0lBRUQsU0FBUyxpQkFBaUIsQ0FBRSxXQUFtQjtRQUUzQyxPQUFPO1lBQ0gsS0FBSyxFQUFFLENBQUMsQ0FBQyxRQUFRLENBQUUsNkJBQTZCLENBQUU7WUFDbEQsU0FBUyxFQUFFLFlBQVk7WUFDdkIsUUFBUSxFQUFFLElBQUk7WUFDZCxRQUFRLEVBQUUsQ0FBRSxFQUFFLEVBQUcsRUFBRSxDQUFDLG1CQUFtQixDQUFFLEVBQUUsQ0FBRTtZQUM3QyxJQUFJLEVBQUUsQ0FBRSxFQUFFLEVBQUcsRUFBRSxDQUFDLFFBQVEsQ0FBRSxFQUFFLEVBQUUsV0FBVyxDQUFFO1NBQzlDLENBQUM7SUFDTixDQUFDO0lBRUQsU0FBUyxTQUFTLENBQUUsRUFBVyxFQUFFLE1BQW9CO1FBRWpELEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxVQUFVLEdBQUcsTUFBTSxDQUFDO1FBRWhDLE1BQU0sTUFBTSxHQUFHLEVBQUUsQ0FBQyxxQkFBcUIsQ0FBRSxTQUFTLENBQUUsQ0FBQztRQUNyRCxNQUFNLENBQUMsaUJBQWlCLENBQUUsWUFBWSxFQUFFLE1BQU0sQ0FBQyxLQUFLLENBQUUsQ0FBQztRQUN2RCxNQUFNLENBQUMsV0FBVyxDQUFFLGFBQWEsRUFBRSxNQUFNLENBQUMsV0FBVyxJQUFJLEVBQUUsQ0FBRSxDQUFDO1FBQzlELEVBQUUsQ0FBQyxxQkFBcUIsQ0FBRSwyQkFBMkIsQ0FBRSxDQUFDLE9BQU8sR0FBRyxNQUFNLENBQUMsUUFBUSxDQUFDO1FBRWxGLGdCQUFnQixDQUFFLEVBQUUsRUFBRSxNQUFNLENBQUMsU0FBUyxDQUFFLENBQUM7UUFDekMsY0FBYyxDQUFFLEVBQUUsRUFBRSxTQUFTLENBQUUsQ0FBQztJQUNwQyxDQUFDO0lBRUQsU0FBUyxnQkFBZ0IsQ0FBRSxFQUFXLEVBQUUsY0FBdUI7UUFFM0QsTUFBTSxNQUFNLEdBQUcsS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLFVBQVUsQ0FBQztRQUN0QyxJQUFLLENBQUMsTUFBTTtZQUNSLE9BQU87UUFFWCxNQUFNLFFBQVEsR0FBRyxFQUFFLENBQUMscUJBQXFCLENBQUUsNkJBQTZCLENBQXVCLENBQUM7UUFDaEcsTUFBTSxNQUFNLEdBQUcsTUFBTSxDQUFDLFFBQVEsQ0FBRSxFQUFFLENBQUUsQ0FBQztRQUdyQyxJQUFLLE1BQU0sQ0FBQyxRQUFRLEVBQ3BCO1lBQ0ksTUFBTSxNQUFNLEdBQUcsRUFBRSxDQUFDLHFCQUFxQixDQUFFLFNBQVMsQ0FBRSxDQUFDO1lBQ3JELE1BQU0sQ0FBQyxvQkFBb0IsQ0FBRSxjQUFjLEVBQUUsTUFBTSxDQUFDLE1BQU0sQ0FBRSxDQUFDO1lBQzdELE1BQU0sQ0FBQyxpQkFBaUIsQ0FBRSxZQUFZLEVBQUUsQ0FBQyxDQUFDLFFBQVEsQ0FBRSxtQ0FBbUMsRUFBRSxNQUFNLENBQUUsQ0FBRSxDQUFDO1NBQ3ZHO1FBRUQsUUFBUSxDQUFDLHVCQUF1QixDQUFFLENBQUUsUUFBUSxFQUFFLFNBQVMsRUFBRSxVQUFVLEVBQUcsRUFBRTtZQUVwRSxNQUFNLFVBQVUsR0FBRyxPQUFPLElBQUksTUFBTSxDQUFFLFNBQVMsQ0FBRSxDQUFDO1lBQ2xELElBQUssQ0FBQyxVQUFVLElBQUksQ0FBQyxVQUFVLENBQUMsT0FBTyxFQUFFLEVBQ2xEO2dCQUNhLFVBQVUsR0FBSSxDQUFDLENBQUMsV0FBVyxDQUFFLE9BQU8sRUFBRSxRQUFRLEVBQUUsRUFBRSxDQUFFLENBQUM7YUFDeEQ7WUFFRCxnQkFBZ0IsQ0FBRSxVQUFVLEVBQUUsVUFBVSxDQUFDLENBQUMsQ0FBQyxvQkFBb0IsQ0FBQyxDQUFDLENBQUMscUJBQXFCLENBQUUsQ0FBQztZQUVuRyxJQUFJLFVBQVUsRUFDTDtnQkFDSSxXQUFXLENBQUUsRUFBRSxFQUFFLFVBQVUsRUFBRSxNQUE2QixFQUFFLFNBQVMsQ0FBRSxDQUFDO2FBQzNFO2lCQUVEO2dCQUNJLG9CQUFvQixDQUFFLEVBQUUsRUFBRSxVQUFVLEVBQUUsTUFBTSxFQUFFLFNBQVMsQ0FBRSxDQUFDO2FBQzdEO1lBRVYsT0FBTyxVQUFVLENBQUM7UUFDbkIsQ0FBQyxDQUFDLENBQUM7UUFFRyxRQUFRLENBQUMsZUFBZSxDQUFFLE1BQU0sQ0FBQyxNQUFNLENBQUUsQ0FBQztRQUUxQyxJQUFJLENBQUMsY0FBYztZQUNmLFFBQVEsQ0FBQyxXQUFXLEVBQUUsQ0FBQztJQUMvQixDQUFDO0lBSUQsU0FBUyxnQkFBZ0IsQ0FBRSxNQUFlLEVBQUUsU0FBaUI7UUFFekQsSUFBSyxNQUFNLENBQUMsa0JBQWtCLENBQUUsY0FBYyxFQUFFLEVBQUUsQ0FBRSxLQUFLLFNBQVMsRUFDbEU7WUFDSSxPQUFPO1NBQ1Y7UUFFRCxNQUFNLENBQUMsdUJBQXVCLEVBQUUsQ0FBQztRQUNqQyxNQUFNLENBQUMsV0FBVyxDQUFFLDJCQUEyQixDQUFFLENBQUM7UUFDbEQsTUFBTSxDQUFDLFdBQVcsQ0FBRSw0QkFBNEIsQ0FBRSxDQUFDO1FBQ25ELG9CQUFvQixDQUFFLE1BQU0sRUFBRSxTQUFTLENBQUUsQ0FBQztRQUMxQyxNQUFNLENBQUMsa0JBQWtCLENBQUUsY0FBYyxFQUFFLFNBQVMsQ0FBRSxDQUFDO0lBQzNELENBQUM7SUFFRCxTQUFTLFVBQVUsQ0FBRSxNQUFxQixFQUFFLFFBQWdCO1FBRXhELE1BQU0sT0FBTyxHQUFHLFlBQVksQ0FBRSxRQUFRLENBQUUsSUFBSSxZQUFZLENBQUUsWUFBWSxDQUFFLENBQUM7UUFFekUsT0FBTyxDQUFFLEdBQUcsTUFBTSxDQUFFLENBQUMsSUFBSSxDQUFFLENBQUUsQ0FBQyxFQUFFLENBQUMsRUFBRyxFQUFFLENBQ2xDLE9BQU8sQ0FBRSxDQUFDLEVBQUUsQ0FBQyxDQUFFLElBQUksQ0FBRSxlQUFlLENBQUUsQ0FBQyxDQUFFLEdBQUcsZUFBZSxDQUFFLENBQUMsQ0FBRSxDQUFFLElBQUksWUFBWSxDQUFFLENBQUMsRUFBRSxDQUFDLENBQUUsQ0FBRSxDQUFDO0lBQ3JHLENBQUM7SUFFRCxTQUFTLGNBQWMsQ0FBRSxFQUFVO1FBRS9CLE1BQU0sU0FBUyxHQUFHLFlBQVksQ0FBQyw2QkFBNkIsQ0FBRSxvQkFBb0IsRUFBRSxzQkFBc0IsQ0FBQyxVQUFVLENBQUUsQ0FBQztRQUN4SCxJQUFJLGtCQUFrQixHQUFHLENBQUMsQ0FBQTtRQUUxQixJQUFLLHNCQUFzQixDQUFDLFVBQVUsSUFBSSxZQUFZLENBQUMsK0JBQStCLENBQUUsb0JBQW9CLEVBQUUsU0FBUyxFQUFFLGNBQWMsQ0FBRSxFQUN6STtZQUVJLGtCQUFrQixHQUFHLFlBQVksQ0FBQywrQkFBK0IsQ0FBRSxvQkFBb0IsRUFBRSxTQUFTLEVBQUUsb0JBQW9CLENBQUUsQ0FBQztZQUMzSCxrQkFBa0IsR0FBRyxDQUFFLGtCQUFrQixLQUFLLElBQUksSUFBSSxrQkFBa0IsS0FBSyxTQUFTLENBQUUsQ0FBQyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxrQkFBa0IsQ0FBQztTQUNySDtRQUVELElBQUksS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLGdCQUFnQixHQUFHLENBQUMsRUFDcEM7WUFDSSxNQUFNLGNBQWMsR0FBRyxFQUFFLENBQUMscUJBQXFCLENBQUUsMkJBQTJCLENBQUUsQ0FBQztZQUMvRSxZQUFZLENBQUUsRUFBRSxFQUFFLDJCQUEyQixDQUFFLENBQUM7WUFFaEQsTUFBTSxXQUFXLEdBQUcsa0JBQWtCLEdBQUcsS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLGdCQUFnQixDQUFDO1lBQ3RFLEVBQUUsQ0FBQyxvQkFBb0IsQ0FBRSxTQUFTLEVBQUUsV0FBVyxDQUFFLENBQUM7WUFFbEQsU0FBUyxrQkFBa0I7Z0JBR3ZCLFdBQVcsRUFBRSxDQUFDO2dCQUNkLEVBQUUsQ0FBQyxxQkFBcUIsQ0FBRSx3QkFBd0IsQ0FBRSxDQUFDLFlBQVksQ0FBRSwwQ0FBMEMsQ0FBRSxDQUFDO2dCQUNoSCxFQUFFLENBQUMsb0JBQW9CLENBQUUsU0FBUyxFQUFFLGtCQUFrQixDQUFFLENBQUM7WUFDN0QsQ0FBQztZQUVELGtCQUFrQixDQUFDLFNBQVMsQ0FDeEIsY0FBYyxFQUNkLEVBQUUsQ0FBQyxxQkFBcUIsQ0FBRSx3QkFBd0IsQ0FBRSxFQUNwRCxLQUFLLENBQUUsRUFBRSxDQUFFLENBQUMsZ0JBQWdCLEVBQzVCLGtCQUFrQixDQUNyQixDQUFDO1lBRUYsS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLGdCQUFnQixHQUFHLENBQUMsQ0FBQztTQUNwQzthQUVEO1lBQ0ksRUFBRSxDQUFDLG9CQUFvQixDQUFFLFNBQVMsRUFBRSxrQkFBa0IsQ0FBRSxDQUFDO1NBQzVEO0lBQ0wsQ0FBQztJQUVELFNBQVMsZ0JBQWdCLENBQUUsRUFBVTtRQUVqQyxNQUFNLFdBQVcsR0FBRyxFQUFFLENBQUMscUJBQXFCLENBQUUsMkJBQTJCLENBQWdCLENBQUM7UUFDMUYsV0FBVyxDQUFDLGNBQWMsRUFBRSxDQUFDO1FBQzdCLFdBQVcsQ0FBQyxJQUFJLEdBQUcsRUFBRSxDQUFDO0lBQzFCLENBQUM7SUFFRCxTQUFTLG1CQUFtQixDQUFFLEVBQVc7UUFFckMsTUFBTSxRQUFRLEdBQUcsRUFBRSxDQUFDLHFCQUFxQixDQUFFLFdBQVcsQ0FBRSxDQUFDO1FBQ3pELE1BQU0sU0FBUyxHQUFHLDRCQUE0QixDQUFDLE1BQU0sQ0FBQztRQUV0RCxLQUFNLElBQUksQ0FBQyxHQUFHLFNBQVMsR0FBQyxDQUFDLEVBQUUsQ0FBQyxJQUFJLENBQUMsRUFBRSxFQUFFLENBQUMsRUFDdEM7WUFDSSxNQUFNLEtBQUssR0FBSSw0QkFBNEIsQ0FBQyxDQUFDLENBQStCLENBQUM7WUFDN0UsSUFBSSxPQUFPLEdBQUcsUUFBUSxDQUFDLHFCQUFxQixDQUFFLHFCQUFxQixHQUFHLEtBQUssQ0FBQyxRQUFRLENBQUUsQ0FBQTtZQUV0RixJQUFJLENBQUMsT0FBTyxFQUNaO2dCQUNJLE9BQU8sR0FBRyxDQUFDLENBQUMsV0FBVyxDQUFFLE9BQU8sRUFBRSxRQUFRLEVBQUUscUJBQXFCLEdBQUcsS0FBSyxDQUFDLFFBQVEsQ0FBRSxDQUFDO2dCQUNyRixPQUFPLENBQUMsa0JBQWtCLENBQUUsa0JBQWtCLENBQUUsQ0FBQztnQkFDakQsT0FBTyxDQUFDLGlCQUFpQixDQUFFLGFBQWEsRUFBRSxDQUFDLENBQUMsUUFBUSxDQUFFLCtCQUErQixHQUFHLEtBQUssQ0FBQyxLQUFLLENBQUUsQ0FBQyxDQUFDO2FBQzFHO1lBRUQsTUFBTSxTQUFTLEdBQUcsS0FBSyxDQUFFLEVBQUUsQ0FBRSxDQUFDLGlCQUFpQixDQUFDLE1BQU0sQ0FBQyxDQUFFLFFBQTRCLEVBQUcsRUFBRSxDQUFDLFFBQVEsQ0FBQyxLQUFLLEtBQUssS0FBSyxDQUFDLEtBQUssQ0FBRSxDQUFDO1lBQzVILE1BQU0sV0FBVyxHQUFHLE9BQU8sQ0FBQyxxQkFBcUIsQ0FBRSx3QkFBd0IsQ0FBRSxDQUFDO1lBQzlFLFNBQVMsQ0FBQyxPQUFPLENBQUMsQ0FBRSxRQUE0QixFQUFFLEdBQVcsRUFBRyxFQUFFO2dCQUM5RCxJQUFJLE1BQU0sR0FBRyxRQUFRLENBQUMscUJBQXFCLENBQUUsY0FBYyxHQUFHLFFBQVEsQ0FBQyxZQUFZLENBQUUsQ0FBQztnQkFFdEYsSUFBSSxDQUFDLE1BQU0sRUFDWDtvQkFDSSxNQUFNLEdBQUcsQ0FBQyxDQUFDLFdBQVcsQ0FBRSxPQUFPLEVBQUUsV0FBVyxFQUFFLGNBQWMsR0FBRyxRQUFRLENBQUMsWUFBWSxDQUFFLENBQUM7b0JBQ3ZGLG9CQUFvQixDQUFFLE1BQU0sRUFBRSxxQkFBcUIsQ0FBRSxDQUFDO2lCQUN6RDtnQkFFRCxvQkFBb0IsQ0FBRSxFQUFFLEVBQUUsTUFBTSxFQUFFLFNBQVMsRUFBRSxHQUFHLENBQUUsQ0FBQztZQUN2RCxDQUFDLENBQUMsQ0FBQTtTQUNMO0lBQ0wsQ0FBQztJQUVELFNBQVMsV0FBVyxDQUFFLEVBQVUsRUFBRSxVQUFtQixFQUFFLFlBQWdDLEVBQUUsU0FBZ0I7UUFFckcsTUFBTSxXQUFXLEdBQUcsWUFBWSxDQUFFLFNBQVMsQ0FBdUIsQ0FBQTtRQUVsRSxVQUFVLENBQUMsaUJBQWlCLENBQUUsT0FBTyxFQUNqQyxXQUFXLENBQUMsUUFBUSxDQUFDLENBQUM7WUFDdEIsV0FBVyxDQUFDLFVBQVUsQ0FBQyxDQUFDO1lBQ3hCLFdBQVcsQ0FBQyxLQUFLLENBQUMsQ0FBQztnQkFDbkIsUUFBUSxFQUFFLENBQUMsQ0FBQztnQkFDWixXQUFXLENBQUMsUUFBUSxDQUFFLENBQUM7UUFFM0IsZ0JBQWdCLENBQUMsZUFBZSxDQUFFLFVBQVUsRUFBRSxXQUFXLENBQUUsQ0FBQztRQUM1RCwyQkFBMkIsQ0FBRSxXQUFXLEVBQUUsVUFBVSxDQUFFLENBQUM7UUFFdkQsVUFBVSxDQUFDLFdBQVcsQ0FBRSxRQUFRLEVBQUUsU0FBUyxHQUFFLFdBQVcsQ0FBQyxNQUFNLENBQUUsQ0FBQztRQUNsRSxVQUFVLENBQUMsV0FBVyxDQUFFLGNBQWMsRUFBRyxXQUFXLENBQUMsUUFBUSxDQUFDLENBQUMsQ0FBQyxVQUFVLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBRSxDQUFDO1FBQ2xGLFVBQVUsQ0FBQyxxQkFBcUIsQ0FBRSwwQkFBMEIsQ0FBQyxDQUFDLEtBQUssQ0FBQyxTQUFTLEdBQUcsWUFBWSxDQUFDLGtCQUFrQixDQUFFLFdBQVcsQ0FBQyxNQUFNLENBQUUsQ0FBQztRQUN0SSxVQUFVLENBQUMsV0FBVyxDQUFFLFdBQVcsRUFBRSxXQUFXLENBQUMsUUFBUSxDQUFFLENBQUM7UUFFM0QsVUFBVSxDQUFDLHFCQUFxQixDQUFFLHFCQUFxQixDQUFtQixDQUFDLE1BQU0sR0FBRyxXQUFXLENBQUMsTUFBTSxDQUFDO1FBRXZHLFVBQVUsQ0FBQyxxQkFBcUIsQ0FBRSx5QkFBeUIsQ0FBZSxDQUFDLFFBQVEsQ0FDaEYsV0FBVyxDQUFDLEtBQUssQ0FBQyxDQUFDO1lBQ25CLHFEQUFxRCxHQUFHLHNCQUFzQixDQUFDLE9BQU8sR0FBRyxNQUFNLENBQUMsQ0FBQztZQUNqRyxvQ0FBb0MsR0FBSSxXQUFXLENBQUMsT0FBTyxHQUFHLE1BQU0sQ0FDdkUsQ0FBQztRQUVGLFVBQVUsQ0FBQyxhQUFhLENBQUUsYUFBYSxFQUFFLEdBQUUsRUFBRTtZQUN6QyxlQUFlLENBQUUsVUFBVSxFQUFFLFdBQVcsQ0FBQyxNQUFNLENBQUUsQ0FBQztZQUNsRCxnQkFBZ0IsQ0FBQyxhQUFhLENBQUUsVUFBVSxFQUFFLFdBQVcsQ0FBRSxDQUFDO1FBQzlELENBQUMsQ0FBRSxDQUFDO1FBRUosVUFBVSxDQUFDLGFBQWEsQ0FBRSxZQUFZLEVBQUUsR0FBRSxFQUFFO1lBQ3hDLGdCQUFnQixDQUFDLGFBQWEsQ0FBRSxVQUFVLENBQUUsQ0FBQztZQUM3QyxpQkFBaUIsQ0FBRSxVQUFVLENBQUUsQ0FBQztRQUNwQyxDQUFDLENBQUUsQ0FBQztRQUlKLHFCQUFxQixDQUFFLFVBQVUsRUFBRSxXQUFXLENBQUMsTUFBTSxDQUFFLENBQUM7UUFFdEQsVUFBVSxDQUFDLHFCQUFxQixDQUFFLG9CQUFvQixDQUFnQixDQUFDLGFBQWEsQ0FBRSxZQUFZLEVBQUUsR0FBRSxFQUFFO1lBQ3RHLHNCQUFzQixDQUFFLFdBQVcsQ0FBRSxDQUFDO1FBQzFDLENBQUMsQ0FBQyxDQUFDO0lBQ1AsQ0FBQztJQUdELFNBQVMscUJBQXFCLENBQUUsVUFBbUIsRUFBRSxNQUFjO1FBRS9ELE1BQU0sUUFBUSxHQUFHLFVBQVUsQ0FBQyxxQkFBcUIsQ0FBRSxxQkFBcUIsQ0FBMkIsQ0FBQztRQUVwRyxJQUFJLFFBQVEsSUFBSSxRQUFRLENBQUMsT0FBTyxFQUFFO1lBQzlCLFFBQVEsQ0FBQyxhQUFhLENBQUUsTUFBTSxFQUFFLEVBQUUsQ0FBRSxDQUFDO0lBQzdDLENBQUM7SUFFRCxTQUFTLGVBQWUsQ0FBRSxVQUFtQixFQUFFLE1BQWM7UUFFekQsSUFBSSxRQUFRLEdBQUcsVUFBVSxDQUFDLHFCQUFxQixDQUFFLCtCQUErQixDQUFhLENBQUM7UUFDOUYsSUFBSSxRQUFRLEdBQUcsUUFBUSxDQUFDLHFCQUFxQixDQUFFLHFCQUFxQixDQUEyQixDQUFDO1FBRWhHLElBQUksQ0FBQyxRQUFRLEVBQ2I7WUFDSSxRQUFRLEdBQUcsQ0FBQyxDQUFDLFdBQVcsQ0FBRSxxQkFBcUIsRUFBRSxRQUFRLEVBQUUscUJBQXFCLEVBQUU7Z0JBQzlFLEtBQUssRUFBRSwrQkFBK0I7Z0JBQ3RDLDJCQUEyQixFQUFFLE1BQU07Z0JBQ25DLHdCQUF3QixFQUFFLElBQUk7Z0JBQzlCLHdCQUF3QixFQUFFLElBQUk7Z0JBQzlCLE1BQU0sRUFBRSxPQUFPO2dCQUNmLEdBQUcsRUFBQyxnQkFBZ0I7Z0JBQ3BCLGNBQWMsRUFBRSxNQUFNO2dCQUN0QixlQUFlLEVBQUUsQ0FBQztnQkFDbEIsTUFBTSxFQUFFLGlCQUFpQjtnQkFDekIsWUFBWSxFQUFFLE9BQU87Z0JBQ3JCLGFBQWEsRUFBRSxJQUFJO2dCQUNuQixRQUFRLEVBQUUsTUFBTTtnQkFDaEIsWUFBWSxFQUFFLE1BQU07Z0JBQ3BCLE9BQU8sRUFBRSxNQUFNO2dCQUNmLDBDQUEwQyxFQUFFLE9BQU87YUFDdEQsQ0FBMEIsQ0FBQztZQUU1QixRQUFRLENBQUMsaUJBQWlCLENBQUcsRUFBRSxFQUFFLEVBQUUsQ0FBRSxDQUFDO1lBQ3RDLFFBQVEsQ0FBQyxtQkFBbUIsQ0FBRyxFQUFFLEVBQUUsQ0FBQyxDQUFDLENBQUUsQ0FBQztZQUN4QyxRQUFRLENBQUMsbUJBQW1CLENBQUcsQ0FBQyxFQUFFLENBQUMsQ0FBRSxDQUFDO1lBQ3RDLElBQUksZUFBZSxHQUFHLENBQUMsQ0FBQztZQUN4QixRQUFRLENBQUMsaUJBQWlCLENBQUUsZUFBZSxDQUFFLENBQUM7U0FDakQ7UUFJRCxRQUFRLENBQUMsYUFBYSxDQUFFLE1BQU0sRUFBRSxFQUFFLENBQUUsQ0FBQztJQUN6QyxDQUFDO0lBRUQsU0FBUyxpQkFBaUIsQ0FBRSxVQUFtQjtRQUUzQyxJQUFJLFFBQVEsR0FBRyxVQUFVLENBQUMscUJBQXFCLENBQUUscUJBQXFCLENBQTJCLENBQUM7UUFFbEcsSUFBSSxRQUFRLEtBQUssSUFBSSxJQUFJLFFBQVEsQ0FBQyxPQUFPLEVBQUUsRUFDM0M7WUFDSSxRQUFRLENBQUMsV0FBVyxDQUFFLENBQUMsQ0FBRSxDQUFDO1NBQzdCO0lBQ0wsQ0FBQztJQUVELFNBQVMsb0JBQW9CLENBQUUsRUFBVSxFQUFFLFVBQW1CLEVBQUUsWUFBa0IsRUFBRSxTQUFnQjtRQUVoRyxNQUFNLFlBQVksR0FBRyxZQUFZLENBQUUsU0FBUyxDQUF3QixDQUFDO1FBRXJFLFVBQVUsQ0FBQyxpQkFBaUIsQ0FBRSxPQUFPLEVBQUUsWUFBWSxDQUFDLElBQUksQ0FBRSxDQUFDO1FBRTNELGdCQUFnQixDQUFDLGVBQWUsQ0FBRSxVQUFVLEVBQUUsWUFBWSxDQUFFLENBQUM7UUFDN0QsMkJBQTJCLENBQUUsWUFBWSxFQUFFLFVBQVUsQ0FBRSxDQUFDO1FBRXhELFVBQVUsQ0FBQyxXQUFXLENBQUUsVUFBVSxFQUFFLFlBQVksQ0FBQyxLQUFLLEtBQUssRUFBRSxDQUFFLENBQUM7UUFDaEUsVUFBVSxDQUFDLGlCQUFpQixDQUFFLE9BQU8sRUFBRSxDQUFDLENBQUMsUUFBUSxDQUFFLCtCQUErQixHQUFHLFlBQVksQ0FBQyxLQUFLLENBQUUsQ0FBQyxDQUFDO1FBRTFHLFVBQVUsQ0FBQyxxQkFBcUIsQ0FBRSxxQkFBcUIsQ0FBbUIsQ0FBQyxNQUFNLEdBQUcsWUFBWSxDQUFDLE1BQU0sQ0FBQztRQUV4RyxVQUFVLENBQUMscUJBQXFCLENBQUUsc0JBQXNCLENBQWUsQ0FBQyxRQUFRLENBQzdFLG9DQUFvQyxHQUFJLGNBQWMsQ0FBQyxVQUFVLENBQUUsWUFBWSxDQUFDLE9BQU8sQ0FBRSxHQUFHLE1BQU0sQ0FDckcsQ0FBQztRQUVELFVBQVUsQ0FBQyxxQkFBcUIsQ0FBRSxzQkFBc0IsQ0FBZSxDQUFDLFFBQVEsQ0FDN0Usb0NBQW9DLEdBQUksY0FBYyxDQUFDLFVBQVUsQ0FBRSxZQUFZLENBQUMsT0FBTyxDQUFFLEdBQUcsTUFBTSxDQUNyRyxDQUFDO1FBRUYsVUFBVSxDQUFDLGFBQWEsQ0FBRSxhQUFhLEVBQUUsR0FBRSxFQUFFO1lBRXpDLElBQUssb0JBQW9CLEVBQ3pCO2dCQUNJLENBQUMsQ0FBQyxlQUFlLENBQUUsb0JBQW9CLENBQUUsQ0FBQztnQkFDMUMsb0JBQW9CLEdBQUcsSUFBSSxDQUFDO2FBQy9CO1lBRUQsb0JBQW9CLEdBQUcsQ0FBQyxDQUFDLFFBQVEsQ0FBRSxFQUFFLEVBQUUsR0FBRSxFQUFFO2dCQUFDO29CQUN4QyxjQUFjLENBQUUsVUFBVSxFQUFFLFlBQVksQ0FBQyxNQUFNLENBQUUsQ0FBQTtpQkFDcEQ7WUFBQSxDQUFDLENBQUMsQ0FBQztZQUVKLGdCQUFnQixDQUFDLGFBQWEsQ0FBRSxVQUFVLEVBQUUsWUFBWSxDQUFFLENBQUM7UUFDL0QsQ0FBQyxDQUFFLENBQUM7UUFFSixVQUFVLENBQUMsYUFBYSxDQUFFLFlBQVksRUFBRSxHQUFFLEVBQUU7WUFFeEMsSUFBSyxvQkFBb0IsRUFDekI7Z0JBQ0ksQ0FBQyxDQUFDLGVBQWUsQ0FBRSxvQkFBb0IsQ0FBRSxDQUFDO2dCQUMxQyxvQkFBb0IsR0FBRyxJQUFJLENBQUM7YUFDL0I7WUFFRCxnQkFBZ0IsQ0FBQyxhQUFhLENBQUUsVUFBVSxDQUFFLENBQUM7WUFDN0MsY0FBYyxDQUFFLFVBQVUsRUFBRSxZQUFZLENBQUMsTUFBTSxDQUFFLENBQUE7UUFDckQsQ0FBQyxDQUFFLENBQUM7UUFHSixJQUFLLFVBQVUsQ0FBQyxpQkFBaUIsQ0FBRSwrQkFBK0IsQ0FBRSxFQUFFLFNBQVMsQ0FBRSxNQUFNLENBQUU7WUFDckYsY0FBYyxDQUFFLFVBQVUsRUFBRSxZQUFZLENBQUMsTUFBTSxDQUFFLENBQUM7UUFFcEQsVUFBVSxDQUFDLHFCQUFxQixDQUFFLG9CQUFvQixDQUFnQixDQUFDLGFBQWEsQ0FBRSxZQUFZLEVBQUUsR0FBRSxFQUFFO1lBQ3RHLHNCQUFzQixDQUFFLFlBQVksQ0FBRSxDQUFDO1FBQzNDLENBQUMsQ0FBQyxDQUFDO0lBQ1AsQ0FBQztJQUVKLElBQUksb0JBQW9CLEdBQWtCLElBQUksQ0FBQztJQUU1QyxTQUFTLGNBQWMsQ0FBRSxPQUFnQixFQUFFLE1BQWM7UUFFM0QsTUFBTSxNQUFNLEdBQUcsWUFBWSxDQUFDLHFCQUFxQixDQUFFLE1BQU0sRUFBRSxtQ0FBbUMsQ0FBRSxDQUFBO1FBQ2hHLElBQUssTUFBTSxFQUNYO1lBQ0MsTUFBTSxRQUFRLEdBQUcsWUFBWSxDQUFDLDRCQUE0QixDQUFFLE1BQWdCLENBQUUsQ0FBQztZQUMvRSxNQUFNLGFBQWEsR0FBRyxJQUFJLENBQUMsS0FBSyxDQUFFLFFBQVEsQ0FBRSxDQUFDO1lBRTdDLE1BQU0sb0JBQW9CLEdBQUcsT0FBTyxDQUFDLGlCQUFpQixDQUFFLCtCQUErQixDQUFFLENBQUM7WUFDMUYsTUFBTSxXQUFXLEdBQUcsT0FBTyxDQUFDLGlCQUFpQixDQUFFLHFCQUFxQixDQUFhLENBQUM7WUFDbEYsSUFBSyxvQkFBb0IsSUFBSSxXQUFXLEVBQ3hDO2dCQUNDLG9CQUFvQixDQUFDLFFBQVEsQ0FBRSxNQUFNLENBQUUsQ0FBQztnQkFDeEMsV0FBVyxDQUFDLFFBQVEsQ0FBRSxNQUFNLENBQUUsQ0FBQztnQkFDL0IsV0FBVyxDQUFDLFFBQVEsQ0FBRSxhQUFhLENBQUUsVUFBVSxDQUFFLENBQUUsQ0FBQztnQkFDcEQsV0FBVyxDQUFDLElBQUksRUFBRSxDQUFDO2FBQ25CO1NBQ0Q7SUFDRixDQUFDO0lBRUQsU0FBUyxjQUFjLENBQUUsT0FBZ0IsRUFBRSxNQUFjO1FBRXhELElBQUssWUFBWSxDQUFDLHFCQUFxQixDQUFFLE1BQU0sRUFBRSxtQ0FBbUMsQ0FBRSxFQUN0RjtZQUNDLE1BQU0sb0JBQW9CLEdBQUcsT0FBTyxDQUFDLGlCQUFpQixDQUFFLCtCQUErQixDQUFFLENBQUM7WUFDMUYsTUFBTSxXQUFXLEdBQUcsT0FBTyxDQUFDLGlCQUFpQixDQUFFLHFCQUFxQixDQUFhLENBQUM7WUFDbEYsSUFBSyxvQkFBb0IsSUFBSSxXQUFXLEVBQ3hDO2dCQUNDLG9CQUFvQixDQUFDLFdBQVcsQ0FBRSxNQUFNLENBQUUsQ0FBQztnQkFDM0MsV0FBVyxDQUFDLFdBQVcsQ0FBRSxNQUFNLENBQUUsQ0FBQztnQkFDbEMsV0FBVyxDQUFDLElBQUksRUFBRSxDQUFDO2FBQ25CO1NBQ0Q7SUFDRixDQUFDO0lBRUUsU0FBUyxZQUFZLENBQUUsSUFBcUI7UUFFeEMsT0FBTyxFQUFFLEVBQUUsRUFBRSxJQUFJLENBQUMsTUFBTSxFQUFFLElBQUksRUFBRSxJQUFJLENBQUMsV0FBVyxFQUFFLEtBQUssRUFBRSxlQUFlLENBQUUsSUFBSSxDQUFFLEVBQUUsQ0FBQztJQUN2RixDQUFDO0lBRUQsU0FBUywyQkFBMkIsQ0FBRSxXQUEyQixFQUFFLFVBQW1CO1FBRWxGLE1BQU0sUUFBUSxHQUFHLFlBQVksQ0FBRSxXQUFXLENBQUUsQ0FBQztRQUU3QyxZQUFZLENBQUMsSUFBSSxDQUFDLGtCQUFrQixDQUFFLFVBQVUsRUFBRSxjQUFjLEVBQUUsR0FBRSxFQUFFO1lBQ2xFLE1BQU0sY0FBYyxHQUFHLFlBQVksQ0FBQyxJQUFJLENBQUMsZUFBZSxDQUFFLFdBQVcsQ0FBQyxNQUFNLENBQUUsQ0FBQztZQUMvRSxVQUFVLENBQUMsV0FBVyxDQUFFLGVBQWUsRUFBRSxjQUFjLEdBQUcsQ0FBQyxDQUFFLENBQUM7WUFDOUQsVUFBVSxDQUFDLG9CQUFvQixDQUFFLFVBQVUsRUFBRSxjQUFjLENBQUUsQ0FBQztRQUNsRSxDQUFDLENBQUMsQ0FBQztRQUVILFVBQVUsQ0FBQyxxQkFBcUIsQ0FBRSwrQkFBK0IsQ0FBRSxDQUFDLGFBQWEsQ0FBRSxZQUFZLEVBQUUsR0FBRSxFQUFFO1lBQ2pHLFlBQVksQ0FBQyxJQUFJLENBQUMsT0FBTyxDQUFFLFFBQVEsQ0FBRSxDQUFDO1lBRXRDLElBQUksWUFBWSxDQUFDLElBQUksQ0FBQyxlQUFlLENBQUUsV0FBVyxDQUFDLE1BQU0sQ0FBRSxJQUFJLEVBQUUsSUFBSyxZQUFZLENBQUMsSUFBSSxDQUFDLGFBQWEsRUFBRSxJQUFJLEdBQUcsRUFDOUc7Z0JBQ0ksQ0FBQyxDQUFDLGFBQWEsQ0FBRSxxQkFBcUIsRUFBRSw0QkFBNEIsRUFBRSxPQUFPLENBQUUsQ0FBQztnQkFDaEYsT0FBTzthQUNWO1lBQ0QsQ0FBQyxDQUFDLGFBQWEsQ0FBRSxxQkFBcUIsRUFBRSxpQ0FBaUMsRUFBRSxPQUFPLENBQUUsQ0FBQztRQUN6RixDQUFDLENBQUMsQ0FBQztRQUVILFVBQVUsQ0FBQyxxQkFBcUIsQ0FBRSxvQ0FBb0MsQ0FBRSxDQUFDLGFBQWEsQ0FBRSxZQUFZLEVBQUUsR0FBRSxFQUFFO1lBQ3RHLFlBQVksQ0FBQyxJQUFJLENBQUMsYUFBYSxDQUFFLFFBQVEsQ0FBQyxFQUFFLENBQUUsQ0FBQztZQUMvQyxDQUFDLENBQUMsYUFBYSxDQUFFLHFCQUFxQixFQUFFLGlDQUFpQyxFQUFFLE9BQU8sQ0FBRSxDQUFDO1FBQ3pGLENBQUMsQ0FBQyxDQUFDO0lBQ1AsQ0FBQztJQUVELFNBQVMsc0JBQXNCLENBQUUsUUFBcUI7UUFFbEQsTUFBTSxPQUFPLEdBQUcsWUFBWSxDQUFDLHFCQUFxQixDQUM5QyxFQUFFLEVBQ0YsOERBQThELENBQ2pFLENBQUM7UUFFRixJQUFJLFNBQVMsR0FBMEI7WUFDbkMsT0FBTyxFQUFFLFFBQVEsQ0FBQyxNQUFNO1lBQ3hCLFlBQVksRUFBRSxJQUFJO1lBQ2xCLHFCQUFxQixFQUFFLElBQUk7WUFDM0IsZUFBZSxFQUFFLGVBQWUsQ0FBRSxRQUFRLENBQUU7U0FDL0MsQ0FBQTtRQUVELE9BQU8sQ0FBQyxJQUFJLEVBQUUsQ0FBQyxTQUFTLEdBQUcsU0FBUyxDQUFDO0lBQ3pDLENBQUM7SUFFRCxTQUFTLFNBQVMsQ0FBRSxFQUFVLEVBQUUsVUFBaUIsRUFBRSxLQUFZLEVBQUUsUUFBa0I7UUFHL0UsTUFBTSxJQUFJLEdBQUcsRUFBRSxDQUFDLElBQUksRUFBMEQsQ0FBQztRQUMvRSxJQUFJLElBQUksQ0FBRSxVQUFVLENBQUUsRUFDdEI7WUFDSSxDQUFDLENBQUMsZUFBZSxDQUFFLElBQUksQ0FBRSxVQUFVLENBQUcsQ0FBRSxDQUFDO1lBQ3pDLElBQUksQ0FBRSxVQUFVLENBQUUsR0FBRyxJQUFJLENBQUM7U0FDN0I7UUFFRCxJQUFJLENBQUUsVUFBVSxDQUFFLEdBQUcsQ0FBQyxDQUFDLFFBQVEsQ0FBRSxLQUFLLEVBQUUsUUFBUSxDQUFFLENBQUM7SUFDdkQsQ0FBQztJQUdELFNBQVMsbUJBQW1CLENBQUUsUUFBNkIsRUFBRSxXQUFxQjtRQUU5RSxNQUFNLE9BQU8sR0FBRyxDQUFDLENBQUMsUUFBUSxDQUFFLDRCQUE0QixDQUFFLENBQUMsV0FBVyxFQUFFLENBQUM7UUFDekUsTUFBTSxXQUFXLEdBQUcsQ0FBQyxDQUFDLFFBQVEsQ0FBRSxnQ0FBZ0MsQ0FBRSxDQUFDLFdBQVcsRUFBRSxDQUFDO1FBRWpGLE9BQU8sUUFBUSxDQUFDLEdBQUcsQ0FBRSxPQUFPLENBQUMsRUFBRTtZQUN2QixJQUFJLFVBQVUsR0FBRyxDQUFDLENBQUM7WUFFbkIsTUFBTSxJQUFJLEdBQUcsT0FBTyxDQUFDLFVBQVUsQ0FBQyxXQUFXLEVBQUUsQ0FBQztZQUM5QyxNQUFNLEdBQUcsR0FBRyxDQUFFLE9BQU8sQ0FBQyxPQUFPLENBQUUsQ0FBQyxDQUFDLENBQUMsT0FBTyxDQUFDLE9BQU8sQ0FBQyxXQUFXLEVBQUUsQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDO1lBQ3JFLE1BQU0sTUFBTSxHQUFHLE9BQU8sQ0FBQyxZQUFZLENBQUMsV0FBVyxFQUFFLENBQUM7WUFDbEQsTUFBTSxJQUFJLEdBQUcsQ0FBRSxPQUFPLENBQUMsUUFBUSxDQUFFLENBQUMsQ0FBQyxDQUFDLE9BQU8sQ0FBQyxRQUFRLENBQUMsV0FBVyxFQUFFLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQztZQUN4RSxNQUFNLElBQUksR0FBRyxDQUFFLE9BQU8sQ0FBQyxRQUFRLENBQUUsQ0FBQyxDQUFDLENBQUMsT0FBTyxDQUFDLFFBQVEsQ0FBQyxXQUFXLEVBQUUsQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDO1lBQ3hFLE1BQU0sSUFBSSxHQUFHLENBQUUsT0FBTyxDQUFDLElBQUksQ0FBRSxDQUFDLENBQUMsQ0FBQyxPQUFPLENBQUMsSUFBSSxDQUFDLFdBQVcsRUFBRSxDQUFDLENBQUMsQ0FBQyxFQUFFLENBQUM7WUFHaEUsTUFBTSxRQUFRLEdBQUcsT0FBTyxDQUFDLFFBQVEsQ0FBQyxDQUFDLENBQUMsV0FBVyxDQUFDLENBQUMsQ0FBQyxPQUFPLENBQUM7WUFFMUQsTUFBTSxRQUFRLEdBQUcsV0FBVyxDQUFDLEtBQUssQ0FBQyxLQUFLLENBQUMsRUFBRTtnQkFDdkMsSUFBSSxVQUFVLEdBQUcsQ0FBQyxDQUFDO2dCQUVuQixJQUFLLElBQUksS0FBSyxLQUFLLElBQUksSUFBSSxDQUFDLFVBQVUsQ0FBRSxLQUFLLENBQUU7b0JBQUUsVUFBVSxHQUFHLEdBQUcsQ0FBQztxQkFDN0QsSUFBSyxJQUFJLENBQUMsUUFBUSxDQUFFLEtBQUssQ0FBRTtvQkFBRyxVQUFVLEdBQUcsRUFBRSxDQUFDO3FCQUM5QyxJQUFLLEdBQUcsQ0FBQyxRQUFRLENBQUUsS0FBSyxDQUFFO29CQUFFLFVBQVUsR0FBRyxFQUFFLENBQUM7cUJBQzVDLElBQUssTUFBTSxDQUFDLFFBQVEsQ0FBRSxLQUFLLENBQUU7b0JBQUUsVUFBVSxHQUFHLEVBQUUsQ0FBQztxQkFDL0MsSUFBSyxRQUFRLENBQUMsUUFBUSxDQUFFLEtBQUssQ0FBRTtvQkFBRSxVQUFVLEdBQUcsRUFBRSxDQUFDO3FCQUNqRCxJQUFLLElBQUksQ0FBQyxRQUFRLENBQUUsS0FBSyxDQUFFO29CQUFFLFVBQVUsR0FBRyxFQUFFLENBQUM7cUJBQzdDLElBQUssSUFBSSxDQUFDLFFBQVEsQ0FBRSxLQUFLLENBQUUsSUFBSSxJQUFJLENBQUMsUUFBUSxDQUFFLEtBQUssQ0FBRTtvQkFBRSxVQUFVLEdBQUcsRUFBRSxDQUFDO2dCQUU1RSxVQUFVLElBQUksVUFBVSxDQUFDO2dCQUN6QixPQUFPLFVBQVUsR0FBRyxDQUFDLENBQUM7WUFDMUIsQ0FBQyxDQUFDLENBQUM7WUFFSCxPQUFPLEVBQUUsT0FBTyxFQUFFLEtBQUssRUFBRSxVQUFVLEVBQUUsT0FBTyxFQUFFLFFBQVEsRUFBRSxDQUFDO1FBQzdELENBQUMsQ0FBQzthQUNELE1BQU0sQ0FBRSxNQUFNLENBQUMsRUFBRSxDQUFDLE1BQU0sQ0FBQyxPQUFPLENBQUU7YUFDbEMsSUFBSSxDQUFDLENBQUUsQ0FBQyxFQUFFLENBQUMsRUFBRyxFQUFFLENBQUMsQ0FBQyxDQUFDLEtBQUssR0FBRyxDQUFDLENBQUMsS0FBSyxDQUFFO2FBQ3BDLEdBQUcsQ0FBRSxNQUFNLENBQUMsRUFBRSxDQUFDLE1BQU0sQ0FBQyxPQUFPLENBQUUsQ0FBQztJQUN6QyxDQUFDO0lBRUQsU0FBUyxvQkFBb0IsQ0FBRSxTQUErQixFQUFFLFdBQXFCO1FBRWpGLE9BQU8sU0FBUyxDQUFDLEdBQUcsQ0FBRSxJQUFJLENBQUMsRUFBRTtZQUNyQixJQUFJLFVBQVUsR0FBRyxDQUFDLENBQUM7WUFFbkIsTUFBTSxJQUFJLEdBQUcsSUFBSSxDQUFDLElBQUksQ0FBQyxDQUFDLENBQUMsSUFBSSxDQUFDLElBQUksQ0FBQyxXQUFXLEVBQUUsQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDO1lBQ3RELE1BQU0sT0FBTyxHQUFHLElBQUksQ0FBQyxRQUFRLENBQUMsQ0FBQyxDQUFDLElBQUksQ0FBQyxRQUFRLENBQUMsV0FBVyxFQUFFLENBQUMsQ0FBQyxDQUFDLEVBQUUsQ0FBQztZQUNqRSxNQUFNLEtBQUssR0FBRyxJQUFJLENBQUMsS0FBSyxDQUFDLENBQUMsQ0FBQyxDQUFDLENBQUMsUUFBUSxDQUFFLCtCQUErQixHQUFHLElBQUksQ0FBQyxLQUFLLENBQUUsQ0FBQyxXQUFXLEVBQUUsQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDO1lBQ3pHLE1BQU0sS0FBSyxHQUFHLElBQUksQ0FBQyxPQUFPLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxRQUFRLENBQUUsZUFBZSxHQUFHLElBQUksQ0FBQyxPQUFPLENBQUUsQ0FBQyxXQUFXLEVBQUUsQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDO1lBQzdGLE1BQU0sS0FBSyxHQUFHLElBQUksQ0FBQyxPQUFPLENBQUMsQ0FBQyxDQUFDLENBQUMsQ0FBQyxRQUFRLENBQUUsZUFBZSxHQUFHLElBQUksQ0FBQyxPQUFPLENBQUUsQ0FBQyxXQUFXLEVBQUUsQ0FBQyxDQUFDLENBQUMsRUFBRSxDQUFDO1lBRTdGLE1BQU0sUUFBUSxHQUFHLFdBQVcsQ0FBQyxLQUFLLENBQUUsS0FBSyxDQUFDLEVBQUU7Z0JBQ3hDLElBQUksVUFBVSxHQUFHLENBQUMsQ0FBQztnQkFFbkIsSUFBSyxJQUFJLEtBQUssS0FBSyxJQUFJLElBQUksQ0FBQyxVQUFVLENBQUUsS0FBSyxDQUFFO29CQUFFLFVBQVUsR0FBRyxHQUFHLENBQUM7cUJBQzdELElBQUssSUFBSSxDQUFDLFFBQVEsQ0FBRSxLQUFLLENBQUU7b0JBQUcsVUFBVSxHQUFHLEVBQUUsQ0FBQztxQkFDOUMsSUFBSyxPQUFPLENBQUMsUUFBUSxDQUFFLEtBQUssQ0FBRTtvQkFBRSxVQUFVLEdBQUcsRUFBRSxDQUFDO3FCQUNoRCxJQUFLLEtBQUssQ0FBQyxRQUFRLENBQUUsS0FBSyxDQUFFO29CQUFHLFVBQVUsR0FBRyxFQUFFLENBQUM7cUJBQy9DLElBQUssS0FBSyxDQUFDLFFBQVEsQ0FBRSxLQUFLLENBQUUsSUFBSSxLQUFLLENBQUMsUUFBUSxDQUFFLEtBQUssQ0FBRTtvQkFBRSxVQUFVLEdBQUcsRUFBRSxDQUFDO2dCQUU5RSxVQUFVLElBQUksVUFBVSxDQUFDO2dCQUN6QixPQUFPLFVBQVUsR0FBRyxDQUFDLENBQUM7WUFDMUIsQ0FBQyxDQUFDLENBQUM7WUFFSCxPQUFPLEVBQUUsSUFBSSxFQUFFLEtBQUssRUFBRSxVQUFVLEVBQUUsT0FBTyxFQUFFLFFBQVEsRUFBRSxDQUFDO1FBQzFELENBQUMsQ0FBQzthQUNELE1BQU0sQ0FBRSxNQUFNLENBQUMsRUFBRSxDQUFDLE1BQU0sQ0FBQyxPQUFPLENBQUU7YUFDbEMsSUFBSSxDQUFDLENBQUUsQ0FBQyxFQUFFLENBQUMsRUFBRyxFQUFFLENBQUMsQ0FBQyxDQUFDLEtBQUssR0FBRyxDQUFDLENBQUMsS0FBSyxDQUFFO2FBQ3BDLEdBQUcsQ0FBRSxNQUFNLENBQUMsRUFBRSxDQUFDLE1BQU0sQ0FBQyxJQUFJLENBQUUsQ0FBQztJQUN0QyxDQUFDO0lBRUQsU0FBUyxrQkFBa0IsQ0FBRSxFQUFXLEVBQUUsU0FBaUI7UUFFdkQsTUFBTSxNQUFNLEdBQUcsU0FBUyxDQUFDLFdBQVcsRUFBRSxDQUFDLElBQUksRUFBRSxDQUFDLEtBQUssQ0FBQyxLQUFLLENBQUMsQ0FBQyxNQUFNLENBQUUsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxDQUFDLENBQUMsTUFBTSxHQUFHLENBQUMsQ0FBRSxDQUFDO1FBRXZGLElBQUssTUFBTSxDQUFDLE1BQU0sS0FBSyxDQUFDO1lBQ3BCLE9BQU8sRUFBRSxjQUFjLEVBQUUsRUFBRSxFQUFFLGVBQWUsRUFBRSxFQUFFLEVBQUUsQ0FBQztRQUd2RCxNQUFNLEtBQUssR0FBRyxNQUFNLENBQUMsSUFBSSxDQUFFLEdBQUcsQ0FBRSxDQUFDO1FBQ2pDLE1BQU0sTUFBTSxHQUFHLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxXQUFXLENBQUM7UUFDdkMsSUFBSyxNQUFNLElBQUksTUFBTSxDQUFDLEdBQUcsS0FBSyxLQUFLO1lBQy9CLE9BQU8sTUFBTSxDQUFDLE9BQU8sQ0FBQztRQUUxQixNQUFNLE9BQU8sR0FBb0I7WUFDN0IsY0FBYyxFQUFFLG1CQUFtQixDQUFFLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxpQkFBaUIsRUFBRSxNQUFNLENBQUU7WUFDNUUsZUFBZSxFQUFFLG9CQUFvQixDQUFFLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxpQkFBaUIsRUFBRSxNQUFNLENBQUU7U0FDakYsQ0FBQztRQUVGLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxXQUFXLEdBQUcsRUFBRSxHQUFHLEVBQUUsS0FBSyxFQUFFLE9BQU8sRUFBRSxDQUFDO1FBQ2xELE9BQU8sT0FBTyxDQUFDO0lBQ25CLENBQUM7SUFFRCxTQUFTLFdBQVcsQ0FBRSxFQUFXO1FBRTdCLE9BQVMsRUFBRSxDQUFDLHFCQUFxQixDQUFFLDJCQUEyQixDQUFtQixDQUFDLElBQUksQ0FBQztJQUMzRixDQUFDO0lBRUQsU0FBUyxlQUFlLENBQUUsRUFBVztRQUVqQyxPQUFPLFdBQVcsRUFBRSxFQUFFLEVBQUUsS0FBSyxTQUFTLElBQUksQ0FBQyxDQUFDLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxVQUFVLEVBQUUsUUFBUSxDQUFDO0lBQ2pGLENBQUM7SUFHRCxTQUFTLG9CQUFvQixDQUFFLEVBQVc7UUFFdEMsTUFBTSxRQUFRLEdBQUcsV0FBVyxDQUFFLEVBQUUsQ0FBRSxDQUFDLElBQUksRUFBRSxDQUFDLE1BQU0sR0FBRyxDQUFDLENBQUM7UUFFckQsSUFBSyxlQUFlLENBQUUsRUFBRSxDQUFFLEVBQzFCO1lBQ0ksSUFBSyxRQUFRO2dCQUNULGdCQUFnQixDQUFFLEVBQUUsRUFBRSxLQUFLLENBQUUsQ0FBQzs7Z0JBRTlCLE9BQU8sQ0FBRSxFQUFFLENBQUUsQ0FBQztZQUVsQixPQUFPO1NBQ1Y7UUFFRCxJQUFLLENBQUMsUUFBUTtZQUNWLE9BQU87UUFFVCxFQUFFLENBQUMscUJBQXFCLENBQUUsc0JBQXNCLENBQXFCLENBQUMsT0FBTyxHQUFHLElBQUksQ0FBQztRQUN2RixTQUFTLENBQUUsRUFBRSxFQUFFLGlCQUFpQixDQUFFLGNBQWMsQ0FBRSxDQUFFLENBQUM7SUFDekQsQ0FBQztJQUdELFNBQVMsb0JBQW9CLENBQUUsT0FBd0IsRUFBRSxRQUFnQjtRQUVyRSxJQUFLLFFBQVEsS0FBSyxLQUFLLEVBQ3ZCO1lBQ0ksT0FBTyxDQUFFLEdBQUcsT0FBTyxDQUFDLGNBQWMsRUFBRSxHQUFHLE9BQU8sQ0FBQyxlQUFlLENBQUUsQ0FBQztTQUNwRTthQUNJLElBQUssUUFBUSxLQUFLLFFBQVEsRUFDL0I7WUFDSSxPQUFPLE9BQU8sQ0FBQyxlQUFlLENBQUM7U0FDbEM7YUFFRDtZQUNJLE9BQU8sT0FBTyxDQUFDLGNBQWMsQ0FBQyxNQUFNLENBQUUsQ0FBQyxDQUFDLEVBQUUsQ0FBQyxDQUFDLENBQUMsTUFBTSxLQUFLLE1BQU0sQ0FBRSxRQUFRLENBQUUsQ0FBRSxDQUFDO1NBQ2hGO0lBQ0wsQ0FBQztJQUdELFNBQVMsbUJBQW1CLENBQUUsRUFBVztRQUVyQyxNQUFNLE9BQU8sR0FBRyxrQkFBa0IsQ0FBRSxFQUFFLEVBQUUsV0FBVyxDQUFFLEVBQUUsQ0FBRSxDQUFFLENBQUM7UUFDNUQsTUFBTSxLQUFLLEdBQUcsRUFBRSxDQUFDLHFCQUFxQixDQUFFLHNCQUFzQixDQUFtQixDQUFDO1FBRWxGLEtBQU0sTUFBTSxNQUFNLElBQUksRUFBRSxDQUFDLHFCQUFxQixDQUFFLDZCQUE2QixDQUFFLENBQUMsUUFBUSxFQUFFLEVBQzFGO1lBQ0ksTUFBTSxZQUFZLEdBQUcsTUFBTSxDQUFDLGtCQUFrQixDQUFFLGFBQWEsRUFBRSxLQUFLLENBQUUsQ0FBQztZQUN2RSxNQUFNLENBQUMsT0FBTyxHQUFHLFlBQVksS0FBSyxLQUFLLElBQUksb0JBQW9CLENBQUUsT0FBTyxFQUFFLFlBQVksQ0FBRSxDQUFDLE1BQU0sR0FBRyxDQUFDLENBQUM7U0FDdkc7UUFFRCxJQUFJLFVBQVUsR0FBRyxLQUFLLENBQUMsaUJBQWlCLEVBQUUsQ0FBQztRQUMzQyxJQUFLLENBQUMsVUFBVSxJQUFJLENBQUMsVUFBVSxDQUFDLE9BQU8sRUFDdkM7WUFDSSxLQUFLLENBQUMsT0FBTyxHQUFHLElBQUksQ0FBQztZQUNyQixVQUFVLEdBQUcsS0FBSyxDQUFDO1NBQ3RCO1FBRUQsTUFBTSxNQUFNLEdBQUcsb0JBQW9CLENBQUUsT0FBTyxFQUFFLFVBQVUsQ0FBQyxrQkFBa0IsQ0FBRSxhQUFhLEVBQUUsS0FBSyxDQUFFLENBQUUsQ0FBQztRQUN0RyxNQUFNLFFBQVEsR0FBRyxhQUFhLENBQUUsRUFBRSxDQUFFLENBQUMsV0FBVyxFQUFFLENBQUM7UUFDbkQsT0FBTyxVQUFVLENBQUUsTUFBTSxFQUFFLFFBQVEsQ0FBQyxDQUFDLENBQUMsUUFBUSxDQUFDLEVBQUUsQ0FBQyxDQUFDLENBQUMsWUFBWSxDQUFFLENBQUM7SUFDdkUsQ0FBQztJQUVELFNBQVMsa0JBQWtCLENBQUUsRUFBVztRQUVwQyxjQUFjLENBQUMsT0FBTyxDQUFFLEdBQUcsQ0FBQyxFQUFFO1lBQzFCLE1BQU0sS0FBSyxHQUFHLEVBQUUsQ0FBQyxxQkFBcUIsQ0FBRSxHQUFHLENBQUMsS0FBSyxDQUFFLENBQUM7WUFFcEQsS0FBSyxDQUFDLE9BQU8sR0FBRyxHQUFHLENBQUMsV0FBVyxDQUFFLEVBQUUsQ0FBRSxDQUFDO1lBQ3RDLEtBQUssQ0FBQyxhQUFhLENBQUUsWUFBWSxFQUFFLEdBQUUsRUFBRTtnQkFDbkMsSUFBSyxpQkFBaUI7b0JBQUcsT0FBTztnQkFDaEMsUUFBUSxDQUFFLEVBQUUsRUFBRSxHQUFHLENBQUMsR0FBRyxDQUFFLENBQUM7WUFDNUIsQ0FBQyxDQUFDLENBQUM7UUFDUCxDQUFDLENBQUMsQ0FBQztJQUNQLENBQUM7SUFHRCxTQUFTLFFBQVEsQ0FBRSxFQUFXLEVBQUUsR0FBVztRQUV2QyxNQUFNLEdBQUcsR0FBRyxjQUFjLENBQUMsSUFBSSxDQUFFLENBQUMsQ0FBQyxFQUFFLENBQUMsQ0FBQyxDQUFDLEdBQUcsS0FBSyxHQUFHLENBQUUsSUFBSSxjQUFjLENBQUUsQ0FBQyxDQUFFLENBQUM7UUFFN0UsZ0JBQWdCLENBQUUsRUFBRSxDQUFFLENBQUM7UUFDdkIsZ0JBQWdCLENBQUUsRUFBRSxFQUFFLEdBQUcsQ0FBQyxHQUFHLENBQUUsQ0FBQztRQUNoQyxHQUFHLENBQUMsSUFBSSxDQUFFLEVBQUUsQ0FBRSxDQUFDO0lBQ25CLENBQUM7SUFFRCxTQUFTLGdCQUFnQixDQUFFLEVBQVcsRUFBRSxHQUFXO1FBRS9DLGlCQUFpQixHQUFHLElBQUksQ0FBQztRQUV6QixjQUFjLENBQUMsT0FBTyxDQUFFLEdBQUcsQ0FBQyxFQUFFO1lBQ3hCLEVBQUUsQ0FBQyxxQkFBcUIsQ0FBRSxHQUFHLENBQUMsS0FBSyxDQUFxQixDQUFDLE9BQU8sR0FBRyxDQUFFLEdBQUcsQ0FBQyxHQUFHLEtBQUssR0FBRyxDQUFFLENBQUM7UUFDN0YsQ0FBQyxDQUFDLENBQUM7UUFFSCxpQkFBaUIsR0FBRyxLQUFLLENBQUM7UUFFMUIsSUFBSyxHQUFHLEtBQUssWUFBWSxFQUN6QjtZQUNJLGNBQWMsR0FBRyxHQUFHLENBQUM7U0FDeEI7SUFDTCxDQUFDO0lBRUQsU0FBUyxTQUFTLENBQUUsTUFBYztRQUU5QixPQUFPLFdBQVcsQ0FBQyxJQUFJLENBQUUsSUFBSSxDQUFDLEVBQUUsQ0FBQyxJQUFJLENBQUMsRUFBRSxLQUFLLE1BQU0sQ0FBRSxDQUFDO0lBQzFELENBQUM7SUFFRCxTQUFTLFdBQVc7UUFFaEIsT0FBTyxDQUFFLFlBQVksSUFBSSxZQUFZLENBQUMsT0FBTyxFQUFFLENBQUUsQ0FBQyxDQUFDLENBQUMsU0FBUyxDQUFFLFlBQVksQ0FBQyxFQUFFLENBQUUsQ0FBQyxDQUFDLENBQUMsU0FBUyxDQUFDO0lBQ2pHLENBQUM7SUFHRCxTQUFTLGNBQWMsQ0FBRSxFQUFVLEVBQUUsTUFBYztRQUUvQyxrQkFBa0IsQ0FBRSxFQUFFLENBQUUsQ0FBQztRQUV6QixNQUFNLElBQUksR0FBRyxTQUFTLENBQUUsTUFBTSxDQUFFLENBQUM7UUFDakMsTUFBTSxNQUFNLEdBQUcsRUFBRSxDQUFDLHFCQUFxQixDQUFFLE1BQU0sQ0FBYSxDQUFDO1FBQzdELElBQUssQ0FBQyxJQUFJLElBQUksQ0FBQyxNQUFNLEVBQ3JCO1lBRUksT0FBTztTQUNWO1FBRUQsSUFBSyxNQUFNLEtBQUssWUFBWSxFQUM1QjtZQUVJLElBQUssSUFBSSxDQUFDLGVBQWUsRUFDekI7Z0JBQ0ksSUFBSSxDQUFDLE1BQU0sQ0FBRSxFQUFFLENBQUUsQ0FBQztnQkFDbEIsTUFBTSxDQUFDLFlBQVksQ0FBRSxjQUFjLENBQUUsQ0FBQzthQUN6QztZQUVELG9CQUFvQixDQUFFLEVBQUUsQ0FBRSxDQUFDO1lBQzNCLE9BQU87U0FDVjtRQUVELElBQUksQ0FBQyxNQUFNLENBQUUsRUFBRSxDQUFFLENBQUM7UUFFbEIsSUFBSyxZQUFZLElBQUksWUFBWSxDQUFDLE9BQU8sRUFBRSxFQUMzQztZQUNJLFlBQVksQ0FBQyxRQUFRLENBQUUsUUFBUSxDQUFFLENBQUM7U0FDckM7UUFFRCxNQUFNLENBQUMsV0FBVyxDQUFFLFFBQVEsQ0FBRSxDQUFDO1FBQy9CLE1BQU0sQ0FBQyxZQUFZLENBQUUsY0FBYyxDQUFFLENBQUM7UUFDdEMsWUFBWSxHQUFHLE1BQU0sQ0FBQztRQUV0QixvQkFBb0IsQ0FBRSxFQUFFLENBQUUsQ0FBQztRQUMzQixDQUFDLENBQUMsYUFBYSxDQUFFLHFCQUFxQixFQUFFLHlCQUF5QixFQUFFLE9BQU8sQ0FBRSxDQUFDO0lBQ2pGLENBQUM7SUFHRCxTQUFTLFdBQVcsQ0FBRSxFQUFXO1FBRTdCLE1BQU0sTUFBTSxHQUFHLFdBQVcsRUFBRSxFQUFFLEVBQUUsQ0FBQztRQUVqQyxJQUFLLE1BQU0sS0FBSyxTQUFTLEVBQ3pCO1lBQ0ksT0FBTyxDQUFFLEVBQUUsRUFBRyxFQUFFLENBQUMsUUFBUSxDQUFFLEVBQUUsRUFBRSxNQUFNLENBQUUsQ0FBQztTQUMzQztRQUVELElBQUssTUFBTSxLQUFLLFNBQVMsRUFDekI7WUFDSSxPQUFPLEtBQUssQ0FBRSxFQUFFLENBQUUsQ0FBQyxVQUFVLEVBQUUsSUFBSSxDQUFDO1NBQ3ZDO1FBRUQsT0FBTyxTQUFTLENBQUM7SUFDckIsQ0FBQztJQUVELFNBQVMsT0FBTyxDQUFFLEVBQVc7UUFFekIsV0FBVyxDQUFFLEVBQUUsQ0FBRSxFQUFFLENBQUUsRUFBRSxDQUFFLENBQUM7SUFDOUIsQ0FBQztJQUVELFNBQVMsb0JBQW9CLENBQUUsRUFBVztRQUV0QyxNQUFNLFVBQVUsR0FBRyxDQUFDLENBQUMsV0FBVyxDQUFFLEVBQUUsQ0FBRSxDQUFDO1FBQ3ZDLEVBQUUsQ0FBQyxxQkFBcUIsQ0FBRSxnQ0FBZ0MsQ0FBRSxDQUFDLE9BQU8sR0FBRyxDQUFDLFVBQVUsQ0FBQztRQUNuRixFQUFFLENBQUMscUJBQXFCLENBQUUsK0JBQStCLENBQUUsQ0FBQyxPQUFPLEdBQUcsVUFBVSxDQUFDO0lBQ3JGLENBQUM7SUFFRCxTQUFTLFlBQVksQ0FBRSxFQUFVLEVBQUUsT0FBZTtRQUU5QyxNQUFNLE9BQU8sR0FBRyxDQUFDLENBQUMsZUFBZSxFQUFFLENBQUMsaUJBQWlCLENBQUUsT0FBTyxDQUFhLENBQUM7UUFDNUUsSUFBSSxDQUFDLE9BQU8sSUFBSSxjQUFjLENBQUMsUUFBUSxDQUFFLE9BQU8sQ0FBRTtZQUFFLE9BQU87UUFFM0QsY0FBYyxDQUFDLElBQUksQ0FBRSxPQUFPLENBQUUsQ0FBQztRQUMvQixPQUFPLENBQUMsV0FBVyxDQUFFLFFBQVEsQ0FBRSxDQUFDO0lBQ3BDLENBQUM7SUFFRCxTQUFTLFdBQVc7UUFFaEIsTUFBTSxVQUFVLEdBQUcsY0FBYyxDQUFDLEdBQUcsRUFBRSxDQUFDO1FBQ3hDLElBQUssVUFBVSxJQUFJLFVBQVUsQ0FBQyxPQUFPLEVBQUUsRUFDdkM7WUFDSSxVQUFVLENBQUMsUUFBUSxDQUFDLFFBQVEsQ0FBQyxDQUFDO1lBQzlCLE9BQU8sSUFBSSxDQUFDO1NBQ2Y7UUFDRCxPQUFPLEtBQUssQ0FBQztJQUNqQixDQUFDO0lBR0QsU0FBZ0IsZUFBZTtRQUczQixJQUFLLGNBQWMsQ0FBQyxRQUFRLENBQUUsQ0FBQyxDQUFDLGVBQWUsRUFBRSxDQUFDLHFCQUFxQixDQUFDLHdCQUF3QixDQUFFLENBQUMsRUFDbkc7WUFDSSxPQUFPLElBQUksQ0FBQztTQUNmO1FBR0QsSUFBSyxjQUFjLENBQUMsTUFBTSxHQUFHLENBQUMsRUFDOUI7WUFDSSxNQUFNLFVBQVUsR0FBRyxjQUFjLENBQUMsR0FBRyxFQUFHLENBQUM7WUFDekMsQ0FBQyxDQUFDLGVBQWUsRUFBRSxDQUFDLGlCQUFpQixDQUFFLFVBQVUsQ0FBQyxFQUFFLENBQUUsQ0FBQyxRQUFRLENBQUMsUUFBUSxDQUFDLENBQUM7WUFDMUUsT0FBTyxJQUFJLENBQUM7U0FDZjtRQUdELE1BQU0sRUFBRSxHQUFHLENBQUMsQ0FBQyxlQUFlLEVBQUUsQ0FBQztRQUMvQixJQUFLLFdBQVcsQ0FBRSxFQUFFLENBQUUsRUFDdEI7WUFDSSxPQUFPLENBQUUsRUFBRSxDQUFFLENBQUM7WUFDZCxPQUFPLElBQUksQ0FBQztTQUNmO1FBRUQsVUFBVSxFQUFFLENBQUM7UUFDYixPQUFPLElBQUksQ0FBQztJQUNoQixDQUFDO0lBMUJlLCtCQUFlLGtCQTBCOUIsQ0FBQTtJQUtEO1FBQ0ksTUFBTSxFQUFFLEdBQUcsQ0FBQyxDQUFDLGVBQWUsRUFBRSxDQUFDO1FBRS9CLENBQUMsQ0FBQyxvQkFBb0IsQ0FBRSxpQkFBaUIsRUFBRSxFQUFFLEVBQUUsZUFBZSxDQUFFLENBQUM7UUFDdkUsQ0FBQyxDQUFDLG9CQUFvQixDQUFFLG1CQUFtQixFQUFFLEVBQUUsRUFBRSxpQkFBaUIsQ0FBRSxDQUFDO1FBRy9ELENBQUMsQ0FBQyx5QkFBeUIsQ0FBRSx5REFBeUQsRUFBRSxlQUFlLENBQUUsQ0FBQztRQUM3RyxDQUFDLENBQUMseUJBQXlCLENBQUUsa0RBQWtELEVBQUUsZUFBZSxDQUFFLENBQUM7UUFDaEcsQ0FBQyxDQUFDLHlCQUF5QixDQUFFLCtDQUErQyxFQUFFLENBQUUsR0FBRyxJQUFJLEVBQUcsRUFBRSxHQUFHLHVCQUF1QixDQUFFLEdBQUcsSUFBSSxFQUFFLEVBQUUsQ0FBRSxDQUFBLENBQUMsQ0FBQyxDQUFFLENBQUM7UUFFMUksQ0FBQyxDQUFDLG9CQUFvQixDQUFFLDBCQUEwQixFQUFFLEVBQUUsRUFBRSxHQUFHLEVBQUUsQ0FBQyxzQkFBc0IsQ0FBRSxFQUFFLENBQUUsQ0FBRSxDQUFDO1FBRTdGLEVBQUUsQ0FBQyxzQkFBc0IsQ0FBRSxJQUFJLENBQUUsQ0FBQztRQUVsQyxJQUFJLEVBQUUsQ0FBQyxnQkFBZ0IsRUFBRSxFQUN6QjtZQUNJLGVBQWUsRUFBRSxDQUFDO1NBQ3JCO0tBQ1A7QUFDRixDQUFDLEVBLzVEUyxlQUFlLEtBQWYsZUFBZSxRQSs1RHhCIn0=