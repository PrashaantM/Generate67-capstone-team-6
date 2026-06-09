# Project-Starter

Please use the provided folder structure for your docs (project plan, design documenation, communications log, weekly logs and final documentation), source code, tesing, etc.    You are free to organize any additional internal folder structure as required by the project.  The team **MUST** use a branching workflow and once an item is ready, do remember to issue a PR, review and merge in into the master brach.
```
.
├── docs                    # Documentation files (alternatively `doc`)
│   ├── TOC.md              # Table of contents
|   ├── charter/charter.md  # Team Charter
│   ├── plan                # Project Scope and Project Charter
│   ├── design              # Getting started guide
│   ├── final               # Getting started guide
│   ├── logs                # Team Logs
│   └── ...
├── build                   # Compiled files (alternatively `dist`))
├── app                     # Source files (alternatively `lib` or `src`)
├── test/                     # Automated tests directory
│   ├── conftest.py           # Shared testing database fixtures
│   ├── unit/                 # Unit tests (Isolated computations)
│   │   └── test_utilities.py
│   └── integration/          # Integration tests (Speaks to postgres_db container)
│       └── test_database.py
├── tools                   # Tools and utilities
├── LICENSE                 # The license for this project
└── README.md
```
You can find additional information on folder structure convetions [here](https://github.com/kriasoft/Folder-Structure-Conventions).

Also, update your README.md file with the team and client/project information.  You can find details on writing GitHub Markdown [here](https://docs.github.com/en/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax) as well as a [handy cheatsheet](https://enterprise.github.com/downloads/en/markdown-cheatsheet.pdf).
