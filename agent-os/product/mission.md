# Product Mission

## Problem

Flight prices change constantly, and checking them by hand, over and over, is exhausting.

## Target Users

- The author, for personal trips
- Other people who want to monitor their own flights
- It is also a project in its own right

## Solution

A scheduled agent that checks Google Flights and reports to Telegram. What sets it apart:

- **Reports on every run:** the cheapest flight, the run's average, and how it compares to the target price, not only when there is a deal
- **Precise filtering:** departure hours, number of stops and maximum outbound duration, set per trip
- **No server, no cost:** runs on GitHub Actions within SerpApi's free quota
- **Telegram for the whole group:** every recipient gets the same message, with group and approximate per-person prices
