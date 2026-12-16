"use strict";
/// <reference path="../csgo.d.ts" />
var PhotoViewerContextMenu;
(function (PhotoViewerContextMenu) {
    function Init() {
        const elPanel = $.GetContextPanel();
        const strSrc = elPanel.GetAttributeString('src', '');
        const elImage = elPanel.FindChildTraverse('id-photo-viewer-image');
        if (strSrc === '' || !elImage) {
            return;
        }
        elImage.SetImageFromFile(strSrc);
        const strPetKey = elPanel.GetAttributeString('petkey', '');
        const strFileName = elPanel.GetAttributeString('filename', '');
        const bFile = strPetKey !== '' && strFileName !== '';
        const elCopyBtn = elPanel.FindChildInLayoutFile('photo-viewer-copy');
        elCopyBtn.visible = bFile;
        elCopyBtn.SetPanelEvent('onmouseover', () => { UiToolkitAPI.ShowTextTooltip('photo-viewer-copy', '#pet_photo_viewer_copy'); });
        elCopyBtn.SetPanelEvent('onmouseout', () => { UiToolkitAPI.HideTextTooltip(); });
        elCopyBtn.SetPanelEvent('onactivate', () => { GameInterfaceAPI.CopyPetPhotoToClipboard(strPetKey, strFileName); });
        const elOpenBtn = elPanel.FindChildInLayoutFile('photo-viewer-open');
        elOpenBtn.visible = bFile;
        elOpenBtn.SetPanelEvent('onmouseover', () => { UiToolkitAPI.ShowTextTooltip('photo-viewer-open', '#pet_photo_viewer_folder'); });
        elOpenBtn.SetPanelEvent('onmouseout', () => { UiToolkitAPI.HideTextTooltip(); });
        elOpenBtn.SetPanelEvent('onactivate', () => { GameInterfaceAPI.OpenPetPhotoFolder(strPetKey); });
    }
    PhotoViewerContextMenu.Init = Init;
})(PhotoViewerContextMenu || (PhotoViewerContextMenu = {}));
//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY29udGV4dF9tZW51X3Bob3RvX3ZpZXdlci5qcyIsInNvdXJjZVJvb3QiOiIiLCJzb3VyY2VzIjpbIi4uLy4uLy4uLy4uLy4uL2NvbnRlbnQvY3Nnby9wYW5vcmFtYS9zY3JpcHRzL2NvbnRleHRfbWVudXMvY29udGV4dF9tZW51X3Bob3RvX3ZpZXdlci50cyJdLCJuYW1lcyI6W10sIm1hcHBpbmdzIjoiO0FBQUEscUNBQXFDO0FBRXJDLElBQVUsc0JBQXNCLENBaUMvQjtBQWpDRCxXQUFVLHNCQUFzQjtJQUUvQixTQUFnQixJQUFJO1FBRW5CLE1BQU0sT0FBTyxHQUFHLENBQUMsQ0FBQyxlQUFlLEVBQUUsQ0FBQztRQUNwQyxNQUFNLE1BQU0sR0FBRyxPQUFPLENBQUMsa0JBQWtCLENBQUUsS0FBSyxFQUFFLEVBQUUsQ0FBRSxDQUFDO1FBQ3ZELE1BQU0sT0FBTyxHQUFHLE9BQU8sQ0FBQyxpQkFBaUIsQ0FBRSx1QkFBdUIsQ0FBYSxDQUFDO1FBRWhGLElBQUksTUFBTSxLQUFLLEVBQUUsSUFBSSxDQUFDLE9BQU8sRUFDN0I7WUFDQyxPQUFPO1NBQ1A7UUFFRCxPQUFPLENBQUMsZ0JBQWdCLENBQUUsTUFBTSxDQUFFLENBQUM7UUFJbkMsTUFBTSxTQUFTLEdBQUcsT0FBTyxDQUFDLGtCQUFrQixDQUFFLFFBQVEsRUFBRSxFQUFFLENBQUUsQ0FBQztRQUM3RCxNQUFNLFdBQVcsR0FBRyxPQUFPLENBQUMsa0JBQWtCLENBQUUsVUFBVSxFQUFFLEVBQUUsQ0FBRSxDQUFDO1FBQ2pFLE1BQU0sS0FBSyxHQUFHLFNBQVMsS0FBSyxFQUFFLElBQUksV0FBVyxLQUFLLEVBQUUsQ0FBQztRQUVyRCxNQUFNLFNBQVMsR0FBRyxPQUFPLENBQUMscUJBQXFCLENBQUUsbUJBQW1CLENBQUUsQ0FBQztRQUN2RSxTQUFTLENBQUMsT0FBTyxHQUFHLEtBQUssQ0FBQztRQUMxQixTQUFTLENBQUMsYUFBYSxDQUFFLGFBQWEsRUFBRSxHQUFFLEVBQUUsR0FBRSxZQUFZLENBQUMsZUFBZSxDQUFFLG1CQUFtQixFQUFFLHdCQUF3QixDQUFFLENBQUMsQ0FBQyxDQUFDLENBQUUsQ0FBQztRQUNqSSxTQUFTLENBQUMsYUFBYSxDQUFFLFlBQVksRUFBRSxHQUFFLEVBQUUsR0FBRSxZQUFZLENBQUMsZUFBZSxFQUFFLENBQUMsQ0FBQyxDQUFDLENBQUUsQ0FBQztRQUNqRixTQUFTLENBQUMsYUFBYSxDQUFFLFlBQVksRUFBRSxHQUFFLEVBQUUsR0FBRSxnQkFBZ0IsQ0FBQyx1QkFBdUIsQ0FBRSxTQUFTLEVBQUUsV0FBVyxDQUFFLENBQUMsQ0FBQyxDQUFDLENBQUUsQ0FBQztRQUVySCxNQUFNLFNBQVMsR0FBRyxPQUFPLENBQUMscUJBQXFCLENBQUUsbUJBQW1CLENBQUUsQ0FBQztRQUN2RSxTQUFTLENBQUMsT0FBTyxHQUFHLEtBQUssQ0FBQztRQUMxQixTQUFTLENBQUMsYUFBYSxDQUFFLGFBQWEsRUFBRSxHQUFFLEVBQUUsR0FBRSxZQUFZLENBQUMsZUFBZSxDQUFFLG1CQUFtQixFQUFFLDBCQUEwQixDQUFFLENBQUMsQ0FBQyxDQUFDLENBQUUsQ0FBQztRQUNuSSxTQUFTLENBQUMsYUFBYSxDQUFFLFlBQVksRUFBRSxHQUFFLEVBQUUsR0FBRSxZQUFZLENBQUMsZUFBZSxFQUFFLENBQUMsQ0FBQyxDQUFDLENBQUUsQ0FBQztRQUNqRixTQUFTLENBQUMsYUFBYSxDQUFFLFlBQVksRUFBRSxHQUFFLEVBQUUsR0FBRSxnQkFBZ0IsQ0FBQyxrQkFBa0IsQ0FBRSxTQUFTLENBQUUsQ0FBQyxDQUFDLENBQUMsQ0FBRSxDQUFDO0lBQ3BHLENBQUM7SUE5QmUsMkJBQUksT0E4Qm5CLENBQUE7QUFDRixDQUFDLEVBakNTLHNCQUFzQixLQUF0QixzQkFBc0IsUUFpQy9CIn0=