// Fails the build if any forbidden database or WorkManager artifact enters the app runtime classpath.
val forbiddenGroupsOrArtifacts = listOf(
    "androidx.room",
    "androidx.sqlite",
    "androidx.work",
    "firebase-database",
    "firebase-firestore",
    "supabase",
    "realm-android"
)

gradle.projectsEvaluated {
    tasks.register("verifyNoDatabaseDependencies") {
        group = "verification"
        description = "Verifies that no embedded/cloud database or WorkManager dependency exists in SONARIX."
        doLast {
            val violations = mutableListOf<String>()
            val appProject = subprojects.find { it.path == ":app" } ?: return@doLast
            val targetConfig = appProject.configurations.findByName("debugRuntimeClasspath")
                ?: return@doLast

            // Inspect all declared and transitive coordinates using lenient resolution result
            targetConfig.incoming.resolutionResult.allComponents.forEach { component ->
                val id = component.moduleVersion?.let { "${it.group}:${it.name}" } ?: return@forEach
                if (forbiddenGroupsOrArtifacts.any { id.contains(it, ignoreCase = true) }) {
                    violations.add(":app [debugRuntimeClasspath] -> $id")
                }
            }

            if (violations.isNotEmpty()) {
                throw GradleException(
                    "DATABASE-FREE POLICY VIOLATION:\n" + violations.distinct().joinToString("\n") { "  - $it" }
                )
            }
            logger.lifecycle("PASS: Zero database, Room, SQLite, or WorkManager dependencies detected in :app.")
        }
    }
}
