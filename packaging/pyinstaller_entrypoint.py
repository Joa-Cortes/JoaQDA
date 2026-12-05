import multiprocessing
import os
import sys

from joaqda.main import main


if sys.platform == 'win32':
    os.environ['CALIBRE'] = os.path.join(
        os.path.dirname(sys.executable),
        'Calibre2',
    )
elif sys.platform == 'darwin':
    os.environ['CALIBRE'] = os.path.join(
        os.path.dirname(os.path.dirname(sys.executable)),
        'Resources/calibre.app/Contents/MacOS',
    )


if __name__ == '__main__':
    multiprocessing.freeze_support()
    main()
