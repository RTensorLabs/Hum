package labs.rtensor.music

import androidx.activity.ComponentActivity
import androidx.compose.runtime.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.lifecycle.Lifecycle
import labs.rtensor.music.data.*
import labs.rtensor.music.recommendations.RecommendationEngine
import labs.rtensor.music.ui.MusicApp
import labs.rtensor.music.ui.SongActionCallbacks
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Library > Playlists lists the Spotify account's playlists beside the phone's and YouTube's. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SpotifyPlaylistsUiTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()
    private fun list(letter: String, title: String) = "spotify:playlist:${letter.repeat(22)}".let { FeedEntry(it, title, "", "", "spotify_playlist", it, "") }
    private val state = MusicState(look = LookChoice.HUM, reducedMotion = true, account = AccountState(connected = true), spotifyAccount = AccountState(connected = true),
        recommendationEngine = RecommendationEngine.SPOTIFY, playlists = listOf(UserPlaylist("device:1", "On the phone"), UserPlaylist("PLone", "From YouTube", remote = true)),
        spotifyPlaylists = listOf(list("n", "Made today"), list("o", "Last week")))
    private fun openPlaylists() {
        compose.onNodeWithContentDescription("Library").performClick()
        compose.onNodeWithContentDescription("Playlists").performClick()
        compose.waitForIdle()
    }
    private fun top(text: String) = compose.onNodeWithText(text).assertIsDisplayed().fetchSemanticsNode().boundsInRoot.top

    @Test fun spotifyPlaylistsAreListedInOrderAheadOfTheAccountNotInUse() {
        compose.setContent { MusicApp(state) }
        openPlaylists()
        assertTrue(top("On the phone") < top("Made today")); assertTrue(top("Made today") < top("Last week")); assertTrue(top("Last week") < top("From YouTube"))
        compose.onAllNodesWithText("Spotify").assertCountEquals(2)
        compose.onNodeWithText("Connect Spotify").assertDoesNotExist()
    }
    @Test fun aSpotifyPlaylistOpensLikeOneOnHomeAndBackReturnsToThePlaylists() {
        var opened: FeedEntry? = null
        compose.setContent {
            var current by remember { mutableStateOf(state) }
            MusicApp(current, onBrowse = { opened = it; current = current.copy(collectionEntry = it, collection = listOf(Track("yt:aaaaaaaaaaa", "Afterimage", "Serein", "https://music.youtube.com/watch?v=aaaaaaaaaaa"))) })
        }
        openPlaylists()
        compose.onNodeWithText("Made today").performClick()
        compose.waitForIdle()
        assertEquals("spotify:playlist:" + "n".repeat(22), opened?.browseId)
        compose.onNodeWithText("Afterimage").assertIsDisplayed()
        // Hum only reads Spotify playlists.
        compose.onNodeWithText("Rename").assertDoesNotExist(); compose.onNodeWithText("Delete playlist").assertDoesNotExist()
        compose.runOnUiThread { compose.activity.onBackPressedDispatcher.onBackPressed() }
        compose.waitForIdle()
        compose.onNodeWithText("Last week").assertIsDisplayed()
    }
    @Test fun comingBackToHumAsksForThePlaylistsAgain() {
        var asked = 0
        compose.setContent { MusicApp(state, songActions = SongActionCallbacks(loadPlaylists = { asked++ })) }
        openPlaylists()
        val before = asked
        assertTrue(before >= 1)
        compose.activityRule.scenario.moveToState(Lifecycle.State.CREATED)
        compose.activityRule.scenario.moveToState(Lifecycle.State.RESUMED)
        compose.waitForIdle()
        assertEquals(before + 1, asked)
    }
    @Test fun aSpotifyProblemIsShownBesideTheOtherPlaylistsAndASignedOutListenerCanConnect() {
        var connect = 0
        var current by mutableStateOf(state.copy(spotifyPlaylists = emptyList(), spotifyPlaylistsError = "Spotify did not answer."))
        compose.setContent { MusicApp(current, onConnectSpotify = { connect++ }) }
        openPlaylists()
        compose.onNodeWithText("Spotify did not answer.").assertIsDisplayed()
        compose.onNodeWithText("From YouTube").assertIsDisplayed()
        current = state.copy(spotifyAccount = AccountState(), spotifyPlaylists = emptyList())
        compose.waitForIdle()
        compose.onNodeWithText("Connect Spotify").performClick()
        assertEquals(1, connect)
    }
}
