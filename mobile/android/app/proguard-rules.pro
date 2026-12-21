# kotlinx.serialization — modele protokołu (pl.kalkmate.proto) są serializowane refleksyjnie przez wygenerowane serializery.
-keepattributes *Annotation*, InnerClasses
-keep,includedescriptorclasses class pl.kalkmate.proto.**$$serializer { *; }
-keepclassmembers class pl.kalkmate.proto.** { *** Companion; }
-keepclasseswithmembers class pl.kalkmate.proto.** { kotlinx.serialization.KSerializer serializer(...); }
