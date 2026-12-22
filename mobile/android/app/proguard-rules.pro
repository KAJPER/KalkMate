# kotlinx.serialization — modele protokołu (pl.kalkmate.proto) są serializowane refleksyjnie przez wygenerowane serializery.
-keepattributes *Annotation*, InnerClasses
-keep,includedescriptorclasses class pl.kalkmate.proto.**$$serializer { *; }
-keepclassmembers class pl.kalkmate.proto.** { *** Companion; }
-keepclasseswithmembers class pl.kalkmate.proto.** { kotlinx.serialization.KSerializer serializer(...); }
-keep,includedescriptorclasses class pl.kalkmate.app.account.**$$serializer { *; }
-keepclassmembers class pl.kalkmate.app.account.** { *** Companion; }
-keepclasseswithmembers class pl.kalkmate.app.account.** { kotlinx.serialization.KSerializer serializer(...); }
