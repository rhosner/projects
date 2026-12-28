# Card faces

From [SVG-cards](https://github.com/htdebeer/SVG-cards) 4.0.2, © 2005 David Bellot and © 2016–2017 Huub de Beer. They're used under the GNU Lesser General Public License 2.1 (see `LICENSE`).

`scripts/extract-cards.py` splits the original sprite into one file per card and makes these changes:
- removes the printed outline;
- in `4c/`, colors clubs green and diamonds blue;
- colors the back red.

To regenerate the files, run `npm install`, then `npm run cards`.
