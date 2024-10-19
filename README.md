# Snikket SDK Demo App

This is a demo of the current prototype of [Snikket SDK](https://github.com/snikket-im/snikket-sdk/).  The UI is mostly slapped together in order to be able to demonstrate all of the capabilities of the SDK.  While it is a working client, it is under heavy development with most focus on the SDK and not the app itself.

## Is this safe?

This app is highly experimental and under heavy development.  Nevertheless, at least one person uses it as their full time desktop client and has had no bad events so far.  Data loss is very unlikely.  Connections are made via websockets directly to your server with no proxy.  Since this is not a standard feature of XMPP servers you may not be able to use the client because of that, but at least all Snikket instances should work.  This code is only tested against Snikket instances and similarly configured prosody, and may behave more erattically in other contexts.

This app stores possibly sensitive data, including message history, on your computer.  Do not use this client from devices you do not trust, such as library computers, etc.

## Is this going to become Snikket Web and/or Cheogram Web?

Maybe, but that is not the primary focus at this time, the primary focus is on SDK developement.

## Why release this now?

Because we need testing and feedback about the behaviour in order to find bugs and missing features in the SDK.

Any and all questions are welcome in the [Sopranica discussion room](xmpp:discuss@conference.soprani.ca)
