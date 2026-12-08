interface ImportMetaEnv {
  readonly VITE_CLOUDINARY_CLOUD_NAME?: string
  readonly VITE_CLOUDINARY_IMAGE_PRESET?: string
  readonly VITE_CLOUDINARY_VIDEO_PRESET?: string
  readonly VITE_CLOUDINARY_FILE_PRESET?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
