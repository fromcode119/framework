import React from 'react';
import { MediaPageController } from '@/app/media/media-page-controller';
import { IMediaItem } from '@/app/media/interfaces/media-item.interface';
import { IMediaPageClientState } from '@/app/media/interfaces/media-page-client-state.interface';
import { IMediaPageHost } from '@/app/media/interfaces/media-page-host.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminServices } from '@/lib/admin-services';
import { FileDownload } from '@/lib/file-download';

/**
 * Orchestration for the media library: binds {@link MediaPageController} I/O to the page-client's
 * state. Hook-free — it only ever touches React through the host.
 */
export class MediaPageActions {
  /** Nested dragenter/dragleave pairs — only the outermost leave clears the overlay. */
  private dragDepth = 0;

  constructor(private readonly host: IMediaPageHost) {}

  async fetchMedia(): Promise<void> {
    const { searchQuery, currentFolderId } = this.host;
    this.host.patch({ loading: true });
    try {
      // Theme assets belong to no folder, so they are only listed at the root — inside a folder they
      // would imply a location they do not have.
      const wantsThemeAssets = currentFolderId === null;
      const [{ items, folders, hasMore }, themeAssets] = await Promise.all([
        MediaPageController.fetchLibrary(currentFolderId, searchQuery),
        wantsThemeAssets ? MediaPageController.fetchThemeAssets() : Promise.resolve([]),
      ]);
      if (!this.host.mounted) return;

      const matchingThemeAssets = searchQuery
        ? MediaPageActions.searchThemeAssets(themeAssets, searchQuery)
        : themeAssets;
      this.host.patch({ items, folders, themeAssets: matchingThemeAssets, hasMore });

      const folderPath = await MediaPageController.fetchFolderPath(currentFolderId);
      if (!this.host.mounted) return;
      this.host.patch({ folderPath });
    } catch (err: any) {
      console.error('Failed to fetch media:', err);
      // Said on the page: a library that failed to load used to look exactly like an empty one.
      if (this.host.mounted) this.host.patch({ error: err?.message || AdminI18n.t('collection.list.loadFailed') });
    } finally {
      if (this.host.mounted) this.host.patch({ loading: false });
    }
  }

  /**
   * Appends the next page.
   *
   * The listing is capped server-side, so without this the library silently showed only the first page
   * and the rest of a real library simply did not exist on screen — worse than the unbounded fetch it
   * replaced, because nothing indicated anything was missing.
   */
  async loadMore(): Promise<void> {
    const { searchQuery, currentFolderId, items, hasMore, loadingMore } = this.host;
    if (!hasMore || loadingMore) return;

    this.host.patch({ loadingMore: true });
    try {
      const page = await MediaPageController.fetchLibrary(currentFolderId, searchQuery, items.length);
      if (!this.host.mounted) return;
      this.host.patch({ items: [...items, ...page.items], hasMore: page.hasMore });
    } catch (err) {
      console.error('Failed to load more media:', err);
    } finally {
      if (this.host.mounted) this.host.patch({ loadingMore: false });
    }
  }

  /** Theme assets are listed client-side, so the library's server search has to be applied here. */
  private static searchThemeAssets(assets: any[], query: string): any[] {
    const needle = String(query || '').toLowerCase();
    return assets.filter((asset: any) => (
      String(asset.filename || '').toLowerCase().includes(needle) ||
      String(asset.relativePath || '').toLowerCase().includes(needle)
    ));
  }

  async createFolder(name: string): Promise<void> {
    this.host.patch({ isActionLoading: true, error: null });
    try {
      await MediaPageController.createFolder(name, this.host.currentFolderId);
      this.host.patch({ isFolderPromptOpen: false });
      void this.host.refresh();
    } catch (err: any) {
      console.error('Failed to create folder:', err);
      this.host.patch({ error: err.message || AdminI18n.t('media.failedToCreateFolder') });
    } finally {
      if (this.host.mounted) this.host.patch({ isActionLoading: false });
    }
  }

  async renameFolder(name: string): Promise<void> {
    const { editingFolder } = this.host;
    if (!editingFolder) return;
    this.host.patch({ isActionLoading: true, error: null });
    try {
      await MediaPageController.renameFolder(editingFolder.id, name);
      this.host.patch({ isRenamePromptOpen: false, editingFolder: null });
      void this.host.refresh();
    } catch (err: any) {
      console.error('Failed to rename folder:', err);
      this.host.patch({ error: err.message || AdminI18n.t('media.failedToRenameFolder') });
    } finally {
      if (this.host.mounted) this.host.patch({ isActionLoading: false });
    }
  }

  async deleteFolder(): Promise<void> {
    const { editingFolder } = this.host;
    if (!editingFolder) return;
    this.host.patch({ isActionLoading: true });
    try {
      await MediaPageController.deleteFolder(editingFolder.id);
      this.host.patch({ isFolderDeleteDialogOpen: false, editingFolder: null });
      void this.host.refresh();
    } catch (err: any) {
      console.error('Delete folder failed:', err);
      this.host.patch({ error: err.message || AdminI18n.t('media.failedToDeleteFolder') });
    } finally {
      if (this.host.mounted) this.host.patch({ isActionLoading: false });
    }
  }

  async move(targetFolderId: number | null): Promise<void> {
    const { movingItem } = this.host;
    if (!movingItem) return;
    this.host.patch({ isActionLoading: true });
    try {
      await MediaPageController.move(movingItem, targetFolderId);
      this.host.patch({ isMoveDialogOpen: false, movingItem: null });
      void this.host.refresh();
    } catch (err: any) {
      console.error('Failed to move item:', err);
      this.host.patch({ error: err.message || AdminI18n.t('media.failedToMoveItem') });
    } finally {
      if (this.host.mounted) this.host.patch({ isActionLoading: false });
    }
  }

  private async uploadFiles(files: FileList | File[]): Promise<void> {
    const list = Array.from(files);
    if (list.length === 0) return;
    this.host.patch({ uploading: true, error: null });
    try {
      await MediaPageController.uploadFiles(list, this.host.currentFolderId);
      void this.host.refresh();
    } catch (err: any) {
      console.error('Upload failed:', err);
      this.host.patch({ error: err?.message || AdminI18n.t('media.uploadFailed') });
    } finally {
      if (this.host.mounted) this.host.patch({ uploading: false });
    }
  }

  async upload(files: FileList | null | undefined): Promise<void> {
    if (!files?.length) return;
    await this.uploadFiles(files);
  }

  handleDragEnter(e: React.DragEvent): void {
    if (!MediaPageController.isFileDrag(e.dataTransfer?.types)) return;
    e.preventDefault();
    e.stopPropagation();
    this.dragDepth += 1;
    this.host.patch({ isDragOver: true });
  }

  handleDragOver(e: React.DragEvent): void {
    if (!MediaPageController.isFileDrag(e.dataTransfer?.types)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  }

  handleDragLeave(e: React.DragEvent): void {
    if (!MediaPageController.isFileDrag(e.dataTransfer?.types)) return;
    e.preventDefault();
    e.stopPropagation();
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0) this.host.patch({ isDragOver: false });
  }

  async handleDrop(e: React.DragEvent): Promise<void> {
    if (!MediaPageController.isFileDrag(e.dataTransfer?.types)) return;
    e.preventDefault();
    e.stopPropagation();
    this.dragDepth = 0;
    this.host.patch({ isDragOver: false });
    await this.upload(e.dataTransfer.files);
  }

  async deleteItem(): Promise<void> {
    const { deletingId } = this.host;
    if (!deletingId) return;
    this.host.patch({ isActionLoading: true });
    try {
      await MediaPageController.deleteItem(deletingId);
      this.host.patchWith((value: IMediaPageClientState) => ({
        items: value.items.filter((i) => i.id !== deletingId),
        isDeleteDialogOpen: false,
        deletingId: null,
      }));
    } catch (err: any) {
      // Every sibling action in this file surfaces `error`; only delete swallowed it, so a failed
      // delete left the confirm dialog sitting open with no message and the item still listed.
      console.error('Delete failed:', err);
      this.host.patch({ error: err?.message || AdminI18n.t('media.failedToDeleteMediaItem') });
    } finally {
      if (this.host.mounted) this.host.patch({ isActionLoading: false });
    }
  }

  async updateDetails(alt: string, caption: string, visibility: string): Promise<void> {
    const { editingItem } = this.host;
    if (!editingItem) return;
    this.host.patch({ isActionLoading: true, error: null });
    try {
      await MediaPageController.updateDetails(Number(editingItem.id), alt, caption, visibility);
      this.host.patchWith((value: IMediaPageClientState) => ({
        items: value.items.map((i) => i.id === editingItem.id
          ? { ...i, alt: alt || null, caption: caption || null, visibility }
          : i),
        editingItem: null,
      }));
    } catch (err: any) {
      console.error('Failed to update media details:', err);
      this.host.patch({ error: err?.message || AdminI18n.t('media.failedToUpdateMediaDetails') });
    } finally {
      if (this.host.mounted) this.host.patch({ isActionLoading: false });
    }
  }

  async optimize(item: IMediaItem): Promise<void> {
    this.host.patch({ optimizingId: Number(item.id), error: null });
    try {
      const optimized = await MediaPageController.optimize(Number(item.id));
      this.host.patchWith((value: IMediaPageClientState) => ({
        items: value.items.map((i) => i.id === item.id ? { ...i, ...optimized } : i),
      }));
    } catch (err: any) {
      console.error('Optimize failed:', err);
      this.host.patch({ error: err?.message || AdminI18n.t('media.failedToOptimizeImage') });
    } finally {
      if (this.host.mounted) this.host.patch({ optimizingId: null });
    }
  }

  /**
   * Saves the file under its own name. A private one is asked for by the page itself: a plain link cannot say
   * which site the page shows, and another tab may have moved the session to a different one since.
   */
  async download(item: IMediaItem): Promise<void> {
    this.host.patch({ error: null });
    if (String(item.visibility || 'public') === 'private') {
      try {
        await FileDownload.save(AdminConstants.ENDPOINTS.MEDIA.ID_RAW(item.id));
      } catch (err: any) {
        if (this.host.mounted) this.host.patch({ error: err?.message || AdminI18n.t('settings.components.downloadFailed') });
      }
      return;
    }
    const link = document.createElement('a');
    link.href = AdminServices.getInstance().media.resolvePreviewUrl(item);
    link.download = item.originalName || '';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
  }
}
