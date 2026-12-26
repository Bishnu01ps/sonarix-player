pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "SONARIX"
include(
    ":app",
    ":native-engine",
    ":core:model",
    ":core:storage",
    ":core:network",
    ":core:sync",
    ":core:updater",
    ":core:analysis",
    ":core:audio"
)
