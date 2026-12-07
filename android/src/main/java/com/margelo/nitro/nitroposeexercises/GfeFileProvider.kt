package com.margelo.nitro.nitroposeexercises

import androidx.core.content.FileProvider

/**
 * Own subclass so the manifest entry cannot clash with another library's
 * FileProvider. Serves only the shared diagnostic log (res/xml/gfe_file_paths.xml).
 */
class GfeFileProvider : FileProvider()
