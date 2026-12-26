// Fails the build if any forbidden database or WorkManager artifact enters the runtime classpath.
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
            subprojects.forEach { proj ->
                proj.configurations
                    .filter { it.isCanBeResolved && (it.name == "debugRuntimeClasspath" || it.name == "releaseRuntimeClasspath") }
                    .forEach { cfg ->
                        cfg.resolvedConfiguration.resolvedArtifacts.forEach { artifact ->
                            val id = "${artifact.moduleVersion.id.group}:${artifact.moduleVersion.id.name}"
                            if (forbiddenGroupsOrArtifacts.any { id.contains(it, ignoreCase = true) }) {
                                violations.add("${proj.path} [${cfg.name}] -> $id")
                            }
                        }
                    }
            }
            if (violations.isNotEmpty()) {
                throw GradleException(
                    "DATABASE-FREE POLICY VIOLATION:\n" + violations.joinToString("\n") { "  - $it" }
                )
            }
            logger.lifecycle("PASS: Zero database, Room, SQLite, or WorkManager dependencies detected.")
        }
    }
}
