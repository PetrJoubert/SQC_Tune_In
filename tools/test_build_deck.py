"""Run:  .venv\\Scripts\\python.exe -m unittest discover -s tools"""

import unittest
from unittest.mock import patch

from build_deck import choose, lookup, read_songs, same_artist, same_title, several


def track(artist, title, year=2000, album="", **extra):
    return {"trackId": 1, "artistName": artist, "trackName": title, "collectionName": album,
            "releaseDate": f"{year}-01-01", "previewUrl": "https://x/p.m4a", **extra}


class Matching(unittest.TestCase):
    def test_harmless_extras_are_accepted(self):
        for found in ["Yeah! (feat. Lil Jon & Ludacris)", "Yeah! - Remastered 2011", "Yeah! (2004 Remaster)",
                      "Yeah! [Single Version]", 'Yeah! (From "A Film" Soundtrack)', "YEAH"]:
            self.assertTrue(same_title("Yeah!", found), found)

    def test_other_versions_are_rejected(self):
        for found in ["Yeah! (Live)", "Yeah! (Live Aid)", "Yeah! - Live at Wembley", "Yeah! (Club Remix)", "Yeah! (Karaoke Version)",
                      "Yeah! (Acoustic)", "Yeah! (Instrumental)", "Yeah! (Taylor's Version)", "Yeah Yeah"]:
            self.assertFalse(same_title("Yeah!", found), found)

    def test_real_titles_keep_their_words(self):
        self.assertTrue(same_title("Live Forever", "Live Forever (Remastered)"))
        self.assertTrue(same_title("Doo Wop (That Thing)", "Doo Wop (That Thing)"))
        self.assertTrue(same_title("Don't Let Go (Love)", "Don’t Let Go (Love)"))

    def test_artists(self):
        self.assertTrue(same_artist("OutKast", "Outkast"))
        self.assertTrue(same_artist("Beyoncé", "Beyonce"))
        self.assertTrue(same_artist("The Weeknd", "The Weeknd & ROSALÍA"))
        self.assertTrue(same_artist("Earth, Wind & Fire", "Earth, Wind and Fire"))
        self.assertTrue(same_artist("Jacksons", "The Jacksons"))
        self.assertFalse(same_artist("Queen", "Queen Tribute Band"))


class Choosing(unittest.TestCase):
    song = {"artist": "Queen", "title": "Song", "year": "1975"}

    def test_prefers_original_year_and_a_studio_album(self):
        best = choose(self.song, [
            track("Queen", "Song", 1975, "Live at Home", trackId=1),
            track("Queen", "Song", 2015, "Again", trackId=2),
            track("Queen", "Song", 1975, "Opera", trackId=3),
        ])
        self.assertEqual(best["trackId"], 3)

    def test_never_guesses(self):
        self.assertIsNone(choose(self.song, [track("Someone Else", "Song"), track("Queen", "Song (Remix)")]))
        self.assertIsNone(choose(self.song, [track("Queen", "Song", previewUrl=None)]))


class ExactRecordings(unittest.TestCase):
    def test_asks_in_batches_and_drops_tracks_without_a_preview(self):
        ids = [str(n) for n in range(150)]
        replies = [[track("A", "One") | {"trackId": 7}], [{"trackId": 120, "trackName": "No preview"}]]
        with patch("build_deck.search", side_effect=replies) as search:
            self.assertEqual(list(lookup(ids)), ["7"])
        self.assertEqual([call.args[1] for call in search.call_args_list], ["lookup", "lookup"])


class SongList(unittest.TestCase):
    def test_a_cell_can_hold_several(self):
        self.assertEqual(several("Rock| Pop"), ["Rock", "Pop"])
        self.assertEqual(several(None), [])

    def test_the_real_list_is_sound(self):
        read_songs()  # stops with the line numbers if anything is wrong


if __name__ == "__main__":
    unittest.main()
