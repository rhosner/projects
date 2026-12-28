# Card faces

From Vectorized Playing Cards 1.3, © 2011 Chris Aguilar, as shipped in the [cardsJS](https://github.com/richardschneider/cardsJS) package. They're used under the GNU Lesser General Public License 3.0 (see `COPYING.LESSER.txt` and `COPYING.txt`).

`scripts/extract-cards.py` makes these changes:
- adds a viewBox so each card scales;
- removes the white card shape (the page draws the paper), the crop marks and the editor metadata;
- in `4c/`, colors clubs green and diamonds blue, court card clothing included;
- renames tens from `10` to `T`, and `Red_Back.svg` to `back.svg`.

To regenerate the files, run `npm install`, then `npm run cards`.
